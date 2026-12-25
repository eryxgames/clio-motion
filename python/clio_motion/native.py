# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""CLIo Motion's C library under Python: the same motion, many times as fast, when the library is there.

Nothing needs it: without it everything runs in Python, as before.  With it a body is stepped in C and its
skeleton, its model's corners and its events come back as plain numbers:

    from clio_motion import native
    if native.load():                               # None when there is no library, or it does not agree with the Python
        b = native.Body("hyena")                    # a character's name; style=dict(STYLE, bounce=1.3)
        b.step(1 / 60, {"speed": 1.4})              # the same inputs as clio_motion.step takes
        b.step(1 / 60)                              # the same again
        b.x, b.z, b.heading, b.speed, b.mode        # where it is and what it is doing
        b.joints()                                  # twelve numbers a joint: place, x, y, z axes
        m = native.bind(mesh.build(rig))            # once for a model; b.points(m) are its corners, three numbers each

The library is looked for in ``CLIO_MOTION_LIB`` if set (``none`` for none), then beside this package (``lib/``
here or one folder up), then in the folders listed in ``DIRS``, then where the system keeps libraries.  It is built
from c/ (``make shared``; ``build.bat`` on Windows).  When it is loaded it is first run against the Python on a
short walk, and not used if the two differ (``status()`` says why): C and Python agree to about nine digits, not to
the last one, so over a long time two bodies given the same inputs can come to step differently.
"""
from __future__ import annotations

import math
import os
import sys
from array import array

try:                                    # not in every Python (one in a browser has none)
    import ctypes
    import ctypes.util
except ImportError:                     # pragma: no cover
    ctypes = None

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = {"win32": "clio_motion.dll", "darwin": "libclio_motion.dylib"}
DIRS = []                               # more folders to look in (a program that fetches the library adds its own)
NIN, NEV = 82, 45
_MANNER = {None: 0, "": 0, "man": 1, "woman": 2, "trained man": 3, "trained woman": 4}
# where a thing's numbers lie among the twenty-six of cm_body_thing, and how many each has
_THING = {"len": (0, 1), "body": (1, 1), "grip": (2, 2), "gripLow": (4, 2), "fore": (7, 2), "magA": (9, 2), "magB": (11, 2), "kick": (13, 1), "rise": (14, 1), "rounds": (15, 1), "reload": (16, 1),
          "seat": (17, 1), "mass": (18, 1), "feed": (19, 1), "com": (20, 2), "back": (22, 1), "pump": (23, 1), "wheel": (24, 1), "rate": (25, 1)}
_HOLD = ("butt", "eye", "near", "each")      # and what a gun for the shoulder needs besides (cm_body_thing_hold)
EVENTS = ("hit", "jump", "land", "fire", "reload", "loaded", "throw", "grab", "putdown", "punch", "strike", "drop", "bite",
          "pounce", "pinch", "sting", "ink", "grip", "top", "die", "mount", "dismount", "take", "place", "fall", "bump", "impact", "splash", "dart",
          "knock", "thud", "rise", "set", "up", "fetched", "trip", "slip", "beat", "alight", "fold", "unfold", "pump", "met", "scabbard", "work")
RODS = ("", "head", "trunk", "arm", "leg", "shield", "sword", "thing")      # what a blade can meet
ITEMS = {"mushroom": 1, "teacup": 2, "book": 3, "apple": 4}
MODES = ("ground", "ladder", "ragdoll", "swim", "fly", "ledge", "ride", "fall", "rise", "soar")
PARTS = ("hip", "back", "shoulder", "head", "elbow", "hand", "knee", "foot", "gun")
KNOCKED = (None, "sways", "steps", "staggers", "falls")
_AT = {"chest": 0, "head": 1, "hips": 2, "knees": 3}
_WAY = {None: 0, "": 0, "sit": 1, "knees": 2}
WINGS = {None: 0, "bat": 1, "dragon": 2, "feathers": 3}
CALLS = {"enter_swim": 1, "leave_swim": 2, "enter_fly": 3, "leave_fly": 4, "enter_ladder": 5, "leave_ladder": 6, "grab_ledge": 7,
         "place": 8, "stand": 9, "dismount": 11, "take_off": 23, "land": 24}
_KIT = {"rifle": 1, "pistols": 2, "sword": 3, "hands": 4, "case": 5, "trolley": 6, "chaingun": 7, "chainguns": 8, "shotgun": 9, "rpg": 10, "flamer": 11, "pistol": 12, "longsword": 13, "katana": 14,
        "hammer": 15, "axe": 16, "pickaxe": 17, "shovel": 18}
_PUNCH = {"jab": 1, "cross": 2, "hook": 3}
_SWING = {"slash": 1, "chop": 2, "thrust": 3, "backhand": 4, "rise": 5, "draw": 6}
_STANCE = {None: 0, "": 0, "middle": 1, "high": 2, "beside": 3, "low": 4, "shoulder": 5}
_WORK = (None, "swing", "hit", "dig", "lift", "throw")

_lib = None                             # the loaded library; False when there is none, or it is off
_why = "not looked for yet"


def library_name(plat=None):
    return NAMES.get(sys.platform if plat is None else plat, "libclio_motion.so")


def find_lib(env=None):
    """The library's path, or None."""
    env = os.environ if env is None else env
    want = env.get("CLIO_MOTION_LIB")
    if want:
        return None if want.lower() in ("none", "off", "no", "0") else want
    name = library_name()
    for folder in [os.path.join(HERE, "lib"), os.path.join(os.path.dirname(HERE), "lib")] + list(DIRS):
        p = os.path.join(folder, name)
        if os.path.isfile(p):
            return p
    return ctypes.util.find_library("clio_motion") if ctypes is not None else None


def _declare(lib):
    c, D, I, P, F = ctypes, ctypes.POINTER(ctypes.c_double), ctypes.POINTER(ctypes.c_int), ctypes.c_void_p, ctypes.POINTER(ctypes.c_float)
    for name, res, args in (
            ("cm_version", c.c_char_p, []), ("cm_body_size", c.c_int, []), ("cm_body_init", c.c_int, [P, c.c_char_p, D]),
            ("cm_body_ground_flat", None, [P]), ("cm_body_ground_waves", c.c_int, [P, c.c_int, D, c.c_int, c.c_double, c.c_double]),
            ("cm_body_ground_steps", c.c_int, [P, c.c_double, c.c_double, c.c_double, c.c_int, c.c_double]),
            ("cm_body_ground_grid", c.c_int, [P, c.c_double, c.c_double, c.c_double, c.c_int, c.c_int, D]),
            ("cm_body_reset", None, [P]), ("cm_body_place", None, [P, c.c_double, c.c_double, c.c_double]),
            ("cm_body_step", c.c_int, [P, D, c.c_double]), ("cm_body_call", c.c_int, [P, c.c_int, D]),
            ("cm_body_mount", c.c_int, [P, P]), ("cm_body_state", None, [P, D]), ("cm_body_events", None, [P, I]),
            ("cm_body_events_n", c.c_int, [P, I, c.c_int]), ("cm_body_take", None, [P, D, c.c_int, c.c_int]), ("cm_body_put", None, [P, D]),
            ("cm_body_water", None, [P, c.c_int, c.c_double]), ("cm_body_dive", None, [P, c.c_double]), ("cm_body_dart", None, [P]),
            ("cm_body_life", None, [P, c.c_double, c.c_int]), ("cm_body_look", None, [P, D]),
            ("cm_body_manner", None, [P, c.c_int, c.c_double, D]), ("cm_body_weight", None, [P, c.c_double, c.c_double, c.c_double, c.c_double]), ("cm_body_ease", None, [P, c.c_double]),
            ("cm_body_low", None, [P, c.c_double]), ("cm_body_parcel", None, [P, c.c_double]), ("cm_body_thing", c.c_int, [P, c.c_int, D]), ("cm_body_thing_now", c.c_int, [P, c.c_int, D]),
            ("cm_body_thing_hold", c.c_int, [P, c.c_int, D]), ("cm_body_props", c.c_int, [P, D, c.c_int]), ("cm_body_head", None, [P, D]),
            ("cm_body_thing_bores", c.c_int, [P, c.c_int, c.c_int, D, c.c_int]), ("cm_body_muzzles", c.c_int, [P, c.c_int, c.c_int, D]), ("cm_body_blows", None, [P, c.c_double, c.c_int]),
            ("cm_body_strike_at", None, [P, D]), ("cm_body_near", None, [P, c.c_int, D]), ("cm_body_near_body", None, [P, P, c.c_int]), ("cm_body_shapes", c.c_int, [P, c.c_int, D, c.c_int]),
            ("cm_body_met", c.c_int, [P, D]), ("cm_body_coming", c.c_double, [P, D]), ("cm_body_parry", None, [P, D, c.c_int]), ("cm_body_hit_on", None, [P, c.c_int]),
            ("cm_body_stance", None, [P, c.c_int]), ("cm_body_scabbard", c.c_int, [P, D]), ("cm_body_drawn", c.c_double, [P]), ("cm_body_reach_of", c.c_double, [P, c.c_int]),
            ("cm_body_item", c.c_int, [P, D]), ("cm_body_work", None, [P, D]), ("cm_body_work_spot", c.c_int, [P, c.c_int, D]), ("cm_body_worked", c.c_int, [P, D]),
            ("cm_body_work_from", c.c_double, [P, c.c_int, D, D, c.c_double, c.c_double, c.c_double, D]),
            ("cm_body_rig", c.c_char_p, [P]), ("cm_body_joints", c.c_int, [P, D]), ("cm_body_moves", c.c_int, [P, D]),
            ("cm_body_joint_name", c.c_char_p, [P, c.c_int]), ("cm_body_joint_parent", c.c_int, [P, c.c_int]),
            ("cm_body_rest", c.c_int, [P, D]), ("cm_body_capsules", c.c_int, [P, D]),
            ("cm_body_points", c.c_int, [P, c.c_int, I, D, D, D]), ("cm_body_skin", c.c_int, [P, c.c_int, D, I, I, D, D, D]),
            ("cm_body_falls_size", c.c_int, []), ("cm_body_give_falls", None, [P, P]), ("cm_body_wings_size", c.c_int, []), ("cm_body_give_wings", None, [P, P]),
            ("cm_body_things", None, [P, c.c_int, D]), ("cm_body_floor", None, [P, c.c_int, D]),
            ("cm_body_minds", None, [P, c.c_double, c.c_double, c.c_double, c.c_int, c.c_double, c.c_int]),
            ("cm_body_hull", c.c_int, [P, c.c_int, D]), ("cm_body_bulk", None, [P, D]), ("cm_body_lost", c.c_int, [P]), ("cm_body_happened", c.c_int, [P, D, c.c_int]),
            ("cm_body_wing_counts", c.c_int, [P, I]), ("cm_body_wing_look", None, [P, I, F]), ("cm_body_wing", c.c_int, [P, c.c_int, D, F, F, D])):
        f = getattr(lib, name)
        f.restype, f.argtypes = res, args


def check(path):
    """The library at ``path``, loaded and found to agree with the Python: ``(library, None)``, or ``(None, why not)``."""
    if ctypes is None:
        return None, "no ctypes here"
    try:
        lib = ctypes.CDLL(path)
        _declare(lib)
    except (OSError, AttributeError) as e:
        return None, "cannot be loaded (%s): %s" % (path, e)
    try:
        worst = _agreement(lib)
    except Exception as e:                               # anything at all: it is not used
        return None, "does not run (%s): %s" % (path, e)
    if not worst < 1e-6:
        return None, "differs from the Python by %.3g on a short walk (%s)" % (worst, path)
    return lib, None


def _agreement(lib):
    """How far the library's skeleton is from the Python's after a short walk, a turn and an attack: the largest
    difference in any number of any joint."""
    from . import STYLE, characters, create_state, rig, step
    worst = 0.0
    for name, act in (("hyena", "bite"), ("soldier", "fire"), ("scorpion", "sting")):
        ch = characters()[name]

        def flat(x, z):
            return 0.0
        S = create_state(ch, flat)
        b = Body(name, lib=lib)
        sk, pose = None, None
        for i in range(90):
            inp = {"speed": 1.2 if i < 60 else 0.0, "heading": 0.7 if i > 30 else None, "armed": True}
            if i == 70:
                inp[act] = True if act == "fire" else {}
            pose = step(S, ch, inp, STYLE, flat, 1 / 60)
            del S.events[:]
            b.step(1 / 60, inp)
            if i % 30 == 29:
                sk = rig.skeleton(ch, pose, sk)
                got = b.joints()
                for j, f in enumerate(sk["frames"]):
                    want = f["o"] + f["x"] + f["y"] + f["z"]
                    worst = max(worst, max(abs(got[12 * j + k] - want[k]) for k in range(12)))
        worst = max(worst, abs(b.x - S.px), abs(b.heading - S.h))
    return worst


def load(env=None):
    """The library (loaded once), or None."""
    global _lib, _why
    if _lib is None:
        _lib = False
        try:
            path = find_lib(env) if ctypes is not None else None
        except Exception as e:                           # a Python with no way to look
            path, _why = None, "cannot look for it here: %s" % e
        else:
            _why = "not here (built from c/ with make shared, or build.bat)" if ctypes is not None else "no ctypes here"
        if path:
            lib, bad = check(path)
            if lib is None:
                _why = bad
            else:
                _lib = lib
                _why = "CLIo Motion %s in C (%s)" % (lib.cm_version().decode("ascii", "replace"), path)
    return _lib or None


def use(on=True, env=None):
    """Turn the library off (``use(False)``: everything in Python), or look for it again."""
    global _lib, _why
    _lib = None
    if not on:
        _lib, _why = False, "turned off"
    else:
        load(env)


def status():
    """What is in use, in a line."""
    load()
    return _why


_KIT_SINCE = {"hands": (0, 26), "case": (0, 26), "trolley": (0, 26), "chaingun": (0, 28), "chainguns": (0, 28), "shotgun": (0, 29), "rpg": (0, 29), "flamer": (0, 29), "pistol": (0, 41),
              "longsword": (0, 45), "katana": (0, 45), "hammer": (0, 46), "axe": (0, 46), "pickaxe": (0, 46), "shovel": (0, 46)}


def has_kit(kit):
    """Whether the library that is loaded knows this kit. (An older one passes over a kit it does not know, and
    the body keeps what it had: whoever draws it from this package's rig for the kit would draw it wrong.)"""
    if kit is None:
        return load() is not None
    try:
        v = tuple(int(x) for x in (version() or "").split(".")[:2])
    except ValueError:
        return False
    return len(v) == 2 and kit in _KIT and v >= _KIT_SINCE.get(kit, (0, 0))


def version():
    lib = load()
    return lib.cm_version().decode("ascii", "replace") if lib else None


# ---------------------------------------------------------------- the inputs as numbers ----------------
def encode(inp, out):
    """A dictionary of inputs (what ``clio_motion.step`` takes) written into ``out`` as the library's 82 numbers.
    The order is the one the recorded runs keep them in (tools/golden.js: inputLine, inputLine3)."""
    g = inp.get

    def v3(at, a):
        out[at], out[at + 1], out[at + 2] = (a[0], a[1], a[2] if len(a) > 2 else 0.0) if a else (0.0, 0.0, 0.0)

    def aimed(at, x):
        t = x.get("target") if isinstance(x, dict) else None
        out[at] = 0.0 if x is None or x is False else 2.0 if t else 1.0
        v3(at + 1, t)
    hit = g("hit")
    h = hit.get("impulse") if isinstance(hit, dict) else None
    mv, pc = g("move"), g("pounce")
    out[0], out[1], out[2] = g("speed") or 0.0, g("crouch") or 0.0, g("steer") or 0.0
    out[3], out[4], out[5], out[6] = (0.0 if g("heading") is None else 1.0), g("heading") or 0.0, g("dir") or 0.0, 1.0 if g("jump") is True else float(g("jump") or 0.0)
    out[7] = 1.0 if h else 0.0
    v3(8, h)
    out[11], out[12], out[13] = (1.0, mv[0], mv[1]) if mv else (0.0, 0.0, 0.0)
    t = pc.get("target") if isinstance(pc, dict) else None
    out[14], out[15] = (0.0 if pc is None or pc is False else 1.0), (1.0 if t else 0.0)
    v3(16, t)
    a = g("aim")
    out[19] = float(len(a)) if a else 0.0
    v3(20, a)
    out[23], out[24], out[25], out[26] = (1.0 if g("fire") else 0.0), (1.0 if g("armed") else 0.0), float(_KIT.get(g("kit"), 0)), \
        (1.0 if g("reload") else 0.0)
    th = g("throw")
    t = th.get("target") if isinstance(th, dict) else None
    out[27] = 0.0 if th is None or th is False else 2.0 if t else 1.0
    v3(28, t)
    pk = g("pickup")
    pk = pk if isinstance(pk, dict) else ({} if pk else None)
    at_, sz = (pk.get("at"), pk.get("size")) if pk is not None else (None, None)
    out[31], out[32] = (1.0 if pk is not None else 0.0), (1.0 if at_ else 0.0)
    v3(33, at_)
    hd = pk.get("heading") if pk is not None else None
    out[36], out[37], out[38] = (0.0 if hd is None else 1.0), hd or 0.0, (1.0 if sz else 0.0)
    out[39], out[40], out[41] = (sz["d"], sz["h"], sz["w"]) if sz else (0.0, 0.0, 0.0)
    out[42], out[43], out[44] = (1.0 if g("putdown") else 0.0), (1.0 if g("guard") else 0.0), (1.0 if g("block") else 0.0)
    pu = g("punch")
    t = pu.get("target") if isinstance(pu, dict) else None
    out[45], out[46] = (float(_PUNCH.get(pu.get("kind"), 1)) if isinstance(pu, dict) else 0.0), (1.0 if t else 0.0)
    v3(47, t)
    tr = g("track")
    out[50] = 1.0 if tr else 0.0
    v3(51, tr)
    sw = g("swing")
    out[54] = float(_SWING.get(sw.get("kind"), 1)) if isinstance(sw, dict) else 0.0
    aimed(55, g("bite"))
    aimed(59, g("pinch"))
    aimed(63, g("sting"))
    aimed(67, g("grab"))
    out[71] = 1.0 if g("ink") else 0.0
    out[72], out[73] = (0.0, 0.0) if g("depth") is None else (1.0, g("depth"))
    out[74], out[75] = (0.0, 0.0) if g("height") is None else (1.0, g("height"))
    out[76], out[77] = (1.0 if g("climb") else 0.0), (1.0 if g("drop") else 0.0)
    die = g("die")
    imp = die.get("impulse") if isinstance(die, dict) else None
    out[78] = 0.0 if die is None or die is False else 2.0 if imp else 1.0
    v3(79, imp)
    return out


# ---------------------------------------------------------------- a model bound, a body ----------------
class Bound:
    """A model's corners made ready for the library (see ``bind``): which joint carries each, and where."""

    def __init__(self, joint, local, order=None):
        k = range(len(joint)) if order is None else order
        self.n = len(k)
        self.joint = (ctypes.c_int * self.n)(*[joint[i] for i in k])
        self.local = (ctypes.c_double * (3 * self.n))(*[c for i in k for c in local[i]])


def bind(model, order=None):
    """What ``mesh.build`` or ``mesh.lines`` gave, made ready for ``Body.points``. ``order``: the corners wanted, in
    the order wanted (all of them, as they come, if not said)."""
    return Bound(model["joint"], model["local"], order)


class Skin:
    """A skin made ready for ``Body.skin``: ``rest`` are the corners in the template pose (glTF's axes, metres) and
    ``carried`` for each its ``[(joint, weight), ...]``."""

    def __init__(self, rest, carried):
        self.n = len(rest)
        self.rest = (ctypes.c_double * (3 * self.n))(*[c for p in rest for c in p])
        self.count = (ctypes.c_int * self.n)(*[len(c) for c in carried])
        pairs = [jw for c in carried for jw in c]
        self.joint = (ctypes.c_int * max(1, len(pairs)))(*[j for j, _w in pairs])
        self.weight = (ctypes.c_double * max(1, len(pairs)))(*[w for _j, w in pairs])


class Body:
    """One body in the library. ``character``: its name; ``style``: a dictionary as ``clio_motion.STYLE``."""

    def __init__(self, character, style=None, lib=None):
        lib = lib or load()
        if lib is None:
            raise RuntimeError("CLIo Motion's library is not in use: %s" % _why)
        self.lib, self.character = lib, character
        self.mem = ctypes.create_string_buffer(lib.cm_body_size())
        self.ptr = ctypes.cast(self.mem, ctypes.c_void_p)
        st = None
        if style:
            st = (ctypes.c_double * 7)(*[float(style[k]) for k in ("bounce", "stride", "arm", "lean", "step", "snap", "still")])
        if lib.cm_body_init(self.ptr, character.encode("ascii"), st) != 0:
            from . import characters
            if character in characters():           # known here, so the library is an older one
                raise ValueError("the library (CLIo Motion %s) has no character called '%s': it is older than this package (%s)"
                                 % (lib.cm_version().decode("ascii", "replace"), character, __import__(__package__).__version__))
            raise ValueError("there is no character called '%s'" % character)
        if style and style.get("life"):
            lib.cm_body_life(self.ptr, float(style["life"]), 0)
        if style and style.get("weight"):
            lib.cm_body_weight(self.ptr, float(style["weight"]), 0.0, 0.0, 0.0)
        if style and style.get("ease"):
            lib.cm_body_ease(self.ptr, float(style["ease"]))
        self._in = (ctypes.c_double * NIN)()
        self._in[24] = 1.0                               # armed
        self._state = (ctypes.c_double * 8)()
        self._ev = (ctypes.c_int * NEV)()
        self._at = (ctypes.c_double * 3)()
        self._it = (ctypes.c_double * 5)()
        self._frame = (ctypes.c_double * 12)()
        self._nums = (ctypes.c_double * (16 * 56))()
        self._kept = []                                  # what the library points at, kept alive: a grid, a mount
        self._falls = self._wings = None                 # room for falls and for wings, made when they are first asked for
        self._sail = None
        self._out = {}
        self._fresh = False
        self._who, self._said = [None], set()            # whom the rods near belong to; what a dictionary of inputs has set

    # the ground (then reset: the body starts again on it)
    def ground_flat(self):
        self.lib.cm_body_ground_flat(self.ptr)

    def ground_waves(self, waves, wall=None):
        """``waves``: ``[height, kx, kz, phase]`` each; ``wall``: ``(x, h)``, a step up beyond x."""
        flat = (ctypes.c_double * max(1, 4 * len(waves)))(*[c for w in waves for c in w])
        if self.lib.cm_body_ground_waves(self.ptr, len(waves), flat, 1 if wall else 0, wall[0] if wall else 0.0, wall[1] if wall else 0.0):
            raise ValueError("at most eight waves")

    def ground_steps(self, x, rise, deep, n, top=1.0):
        """Stairs on the waves last given (or on flat ground): from x on, n steps, each ``rise`` high and ``deep`` deep;
        ``top`` metres beyond the last edge as many the other way. A rise below 0 goes down first."""
        if self.lib.cm_body_ground_steps(self.ptr, x, rise, deep, n, top):
            raise ValueError("steps need a depth above 0")

    def ground_grid(self, x0, z0, cell, nx, nz, heights):
        """Heights at the points of a grid, ``nx`` by ``nz``, ``cell`` apart, from (x0, z0), row after row along x."""
        grid = (ctypes.c_double * (nx * nz))(*heights)
        self._kept.append(grid)
        if self.lib.cm_body_ground_grid(self.ptr, x0, z0, cell, nx, nz, grid):
            raise ValueError("a grid needs a size and a cell above 0")

    def reset(self):
        self.lib.cm_body_reset(self.ptr)
        self._fresh = False

    def place(self, x, z, heading=0.0):
        self.lib.cm_body_place(self.ptr, x, z, heading)
        self._fresh = False

    def step(self, dt, inp=None):
        """One step; ``inp``: the inputs (a dictionary), or None for the same as the last step."""
        if inp is not None:
            sw = inp.get("swing")
            if isinstance(sw, dict):
                self.blows(sw.get("pace") or 1.0, sw.get("go"))
                self.strike_at(sw.get("target"))
            for key, does in (("near", self.near), ("parry", self.parry), ("stance", self.stance), ("work", self.work)):      # (these hold for as long as they are given)
                if inp.get(key):
                    does(inp[key])
                    self._said.add(key)
                elif key in self._said:
                    does()
                    self._said.discard(key)
            hit = inp.get("hit")
            if isinstance(hit, dict) and hit.get("on"):
                self.hit_on(hit["on"])
            encode(inp, self._in)
            tk, pl = inp.get("take"), inp.get("place")
            if tk:
                self.take(tk["at"], tk.get("item"), tk.get("hand"))
            if pl:
                self.put(pl["at"])
            if "low" in inp:
                self.low(inp["low"])
            if inp.get("pickup"):
                self.parcel(inp["pickup"].get("mass", 0.0))
            ok = self.lib.cm_body_step(self.ptr, self._in, dt)
        else:
            ok = self.lib.cm_body_step(self.ptr, None, dt)
        self._fresh = False
        if ok != 0:
            raise ValueError("the step failed")

    def take(self, at, item=None, hand=None):
        """At the next step: take something small with one hand from the point ``at`` of the world. ``item``:
        "mushroom", "teacup", "book", "apple" or its number; ``hand``: 0 the right, 1 the left, None the body's choice."""
        self._at[0], self._at[1], self._at[2] = at[0], at[1], at[2] if len(at) > 2 else 0.0
        self.lib.cm_body_take(self.ptr, self._at, 0 if hand not in (0, 1) else hand + 1, ITEMS.get(item, item if isinstance(item, int) else 0))

    def put(self, at):
        """At the next step: put what is in the hand down at the point ``at`` of the world."""
        self._at[0], self._at[1], self._at[2] = at[0], at[1], at[2] if len(at) > 2 else 0.0
        self.lib.cm_body_put(self.ptr, self._at)

    def water(self, level=None):
        """Water: a level surface at that height, from now on (it stays through a reset). None: no water (a fish is
        then in water everywhere)."""
        self.lib.cm_body_water(self.ptr, 0 if level is None else 1, 0.0 if level is None else level)

    def dive(self, metres):
        """A swimmer: how far under the surface it wants to be, in metres (0: at the surface), from now on."""
        self.lib.cm_body_dive(self.ptr, metres)

    def dart(self):
        """A fish: a burst of speed, at the next step."""
        self.lib.cm_body_dart(self.ptr)

    def life(self, amount=1.0, seed=0):
        """People: how alive they are (0..1; 0, as a new body has it: every stride the same) and whose ways they have (a
        whole number; 0: the average person's). Both stay through a reset. ``style["life"]`` sets the first too."""
        self.lib.cm_body_life(self.ptr, amount, seed)

    def manner(self, who=None, much=1.0):
        """People: how somebody goes about walking: "man", "woman", "trained man", "trained woman", a dict of numbers over
        ``weight.PLAIN``, or None; ``much``: how much of it (0.5: half way from the average person; up to 1.5)."""
        from .weight import PLAIN
        if isinstance(who, dict):
            o = dict(PLAIN, **who)
            self.lib.cm_body_manner(self.ptr, 0, much, (ctypes.c_double * 16)(*[o[k] for k in PLAIN]))
        else:
            self.lib.cm_body_manner(self.ptr, _MANNER[who], much, None)

    def weight(self, felt=1.0, mass=0.0, back=0.0, body=0.0):
        """People: how much of what they carry is felt (0..1), what they weigh themselves (kg; 0: 75), a pack on the back, armour on the body."""
        self.lib.cm_body_weight(self.ptr, felt, mass, back, body)

    def ease(self, amount=1.0):
        """How much of the breaks in its movement are taken out of the pose (0..1): eased.py, js/ease.js."""
        self.lib.cm_body_ease(self.ptr, amount)

    def low(self, amount=1.0):
        """How far the muzzle points down while there is nothing to aim at (0..1), from now on."""
        self.lib.cm_body_low(self.ptr, amount)

    def parcel(self, mass=0.0):
        """What the crates picked up from now on weigh, in kg (0: as a parcel of their size does)."""
        self.lib.cm_body_parcel(self.ptr, mass)

    def blows(self, pace=1.0, go=False):
        """How the blows with a blade are done from now on: how fast (1: as fast as people are), and whether he goes on from where one took him
        instead of stepping back.  (In ``step`` a blow's own ``pace`` and ``go`` do the same.)"""
        self.lib.cm_body_blows(self.ptr, pace, 1 if go else 0)

    def strike_at(self, at=None):
        """Where the blows go that are asked for from now on (x, y, z in the world); None: straight ahead again.  (In ``step`` a blow's own ``target`` does the same.)"""
        self.lib.cm_body_strike_at(self.ptr, (ctypes.c_double * 3)(*at) if at else None)

    def near(self, what=(), who=1):
        """What his blade can meet, until told otherwise: another ``Body`` as it stands now (give it before every step), or rods as ``shapes`` gives them.  Nothing: none."""
        self._who = [None]
        if isinstance(what, Body):
            self._who = [None, who]
            self.lib.cm_body_near_body(self.ptr, what.ptr, 1)
            return
        v = []
        for q in what:
            if q.get("who") not in self._who:
                self._who.append(q["who"])
            v += [*q["a"], *q["b"], q["r"], -1.0 if q.get("give") is None else q["give"], RODS.index(q.get("what") or "") if (q.get("what") or "") in RODS else 7, self._who.index(q.get("who"))]
        self.lib.cm_body_near(self.ptr, len(v) // 10, (ctypes.c_double * max(1, len(v)))(*v))

    def shapes(self, who=None):
        """This body as a blade meets it: rounded rods, in the world (``clio_motion.shapes``)."""
        v = (ctypes.c_double * 240)()
        return [{"a": v[10 * i:10 * i + 3], "b": v[10 * i + 3:10 * i + 6], "r": v[10 * i + 6], "what": RODS[int(v[10 * i + 8])], "who": who} for i in range(self.lib.cm_body_shapes(self.ptr, 0, v, 24))]

    def met(self):
        """What the blade met in the last step (kind, what, who, at, dir, speed in m/s, push in N s, give), or None."""
        v = (ctypes.c_double * 12)()
        if not self.lib.cm_body_met(self.ptr, v):
            return None
        return {"kind": {n: k for k, n in _SWING.items()}[int(v[0])], "what": RODS[int(v[1])], "who": self._who[int(v[2])] if int(v[2]) < len(self._who) else None,
                "at": v[3:6], "dir": v[6:9], "speed": v[9], "push": v[10], "give": v[11]}

    def coming(self):
        """His blow that is on its way (``clio_motion.coming``): at, dir, blade, and in how many seconds (t).  The other one's ``parry`` takes it.  None: there is none."""
        v = (ctypes.c_double * 9)()
        t = self.lib.cm_body_coming(self.ptr, v)
        return {"at": v[0:3], "dir": v[3:6], "blade": v[6:9], "t": t} if t > 0 else None

    def parry(self, what=None, by=None):
        """Ward off what comes (as ``coming`` of the other one gives it), from now until this is called with nothing; ``by``: ``shield`` or ``sword``, or as it comes."""
        if not what:
            self.lib.cm_body_parry(self.ptr, None, 0)
            return
        by = by or what.get("by")
        self.lib.cm_body_parry(self.ptr, (ctypes.c_double * 9)(*what["at"], *what["dir"], *(what.get("blade") or (0, 0, 0))), {"shield": 1, "sword": 2}.get(by, 0))

    def hit_on(self, what=None):
        """What the push of the next step falls on: ``shield``, ``sword``, or the body."""
        self.lib.cm_body_hit_on(self.ptr, {"shield": 1, "sword": 2}.get(what, 0))

    def stance(self, name=None):
        """How a sword is held with both hands between blows, until this is said anew: ``middle``, ``high``, ``beside``, ``low``, or None: before him, and lower when he has stood for a while.
        ``shoulder``: a tool is carried on the shoulder."""
        self.lib.cm_body_stance(self.ptr, _STANCE[name])

    def work(self, what=None):
        """Work with the tool in his hands (clio_motion/tools.py), until this is called with nothing: ``{"at", "into", "rate", "deep", "hold", "to"}``, or True: at something before him."""
        if not what:
            self.lib.cm_body_work(self.ptr, None)
            return
        v = (ctypes.c_double * 19)(1.0)
        if what is not True:
            v[0], v[1], v[2], v[3], v[8] = 2.0, *what["at"], what.get("rate") or 0.0
            for i, key in ((4, "into"), (9, "hold"), (15, "to")):
                if what.get(key):
                    v[i], v[i + 1], v[i + 2], v[i + 3] = 1.0, *what[key]
            if what.get("deep") is not None:
                v[13], v[14] = 1.0, what["deep"]
        self.lib.cm_body_work(self.ptr, v)

    def work_spot(self, side=False):
        """What he would work on if he is not told: ``at``, ``into``, ``to`` (``clio_motion.work_spot``), or None: he has no tool."""
        v = (ctypes.c_double * 9)()
        return {"at": v[0:3], "into": v[3:6], "to": v[6:9]} if self.lib.cm_body_work_spot(self.ptr, 1 if side else 0, v) else None

    def work_from(self, kit, work, heading=0.0, ground=0.0):
        """Where to stand for a piece of work with that tool: ``x``, ``z``, ``heading``, ``far`` (how far off that is: ``clio_motion.work_from``)."""
        v, D3, deep = (ctypes.c_double * 3)(), ctypes.c_double * 3, work.get("deep")
        far = self.lib.cm_body_work_from(self.ptr, _KIT[kit], D3(*work["at"]), D3(*work["into"]) if work.get("into") else None, -1.0 if deep is None else deep, heading or 0.0, ground, v)
        return {"x": v[0], "z": v[1], "heading": v[2], "far": far}

    def worked(self):
        """What the tool did in the last step (``kind``: swing, hit, dig, lift, throw; ``tool``, ``n``, ``pos``, ``dir``, ``speed``, ``mass``; thrown: ``vel``, ``to``, ``falls``), or None."""
        from .body import PROPS
        v = (ctypes.c_double * 15)()
        if not self.lib.cm_body_worked(self.ptr, v):
            return None
        o = {"kind": _WORK[int(v[0])], "tool": list(PROPS)[int(v[1])], "n": int(v[2]), "pos": v[3:6], "dir": v[6:9], "speed": v[9], "mass": v[10]}
        if o["kind"] == "throw":
            l = math.sqrt(sum(x * x for x in o["dir"])) or 1.0
            o.update(vel=o["dir"], dir=[x / l for x in o["dir"]], to=v[11:14], falls=v[14])
        return o

    def scabbard(self):
        """What his blade is drawn from: ``kind``, ``o`` (its mouth), ``dir``, ``up`` (the side the blade's back is on), ``end``, ``held`` (how much the left hand has it), or None."""
        from .body import PROPS
        v = (ctypes.c_double * 14)()
        if not self.lib.cm_body_scabbard(self.ptr, v):
            return None
        return {"kind": list(PROPS)[int(v[0])], "o": v[1:4], "dir": v[4:7], "up": v[7:10], "end": v[10:13], "held": v[13]}

    drawn = property(lambda self: self.lib.cm_body_drawn(self.ptr), doc="How far a blade is drawn: 0 at home, from 0.24 on it slides, from 0.7 on its point is free, 1 in the hand (or both).")

    def reach_of(self, kit):
        """How far from him a slash with that kit lands, without the step (``clio_motion.reach_of``)."""
        return self.lib.cm_body_reach_of(self.ptr, _KIT[kit])

    def muzzles(self, i=0, every=False):
        """Where the shots of the i-th thing in the hands come out, in the world: the ends of the barrels the last one went through, or of every one."""
        v = (ctypes.c_double * 24)()
        return [list(v[3 * k:3 * k + 3]) for k in range(self.lib.cm_body_muzzles(self.ptr, i, 1 if every else 0, v))]

    def thing(self, kind, **numbers):
        """A thing of its own in place of the built-in one ("rifle", "pistol", ...): the numbers of ``PROPS`` that differ (len, grip, fore,
        mass, com ...; butt, eye, near and each of a gun for the shoulder; bores, where its shots come out, and salvo, how many barrels go off together).  With none, the built-in one again.  Gives its numbers as they are then."""
        from .body import PROPS
        n = list(PROPS).index(kind)
        four = {k: numbers.pop(k) for k in _HOLD if k in numbers}
        bores, salvo = numbers.pop("bores", None), numbers.pop("salvo", 1)
        if not numbers and not four and bores is None:
            self.lib.cm_body_thing(self.ptr, n, None)
        v = (ctypes.c_double * 26)()
        self.lib.cm_body_thing_now(self.ptr, n, v)
        if numbers:
            for k, x in numbers.items():
                i, m = _THING[k]
                if k == "fore":
                    v[6] = 0.0 if x is None else 1.0
                    x = x or (0.0, 0.0)
                for e, y in enumerate((x,) if m == 1 else x):
                    v[i + e] = float(y or 0)
            self.lib.cm_body_thing(self.ptr, n, v)
        if four:
            self.lib.cm_body_thing_hold(self.ptr, n, (ctypes.c_double * 4)(*[float("nan") if four.get(k) is None else four[k] for k in _HOLD]))
        if bores is not None:
            self.lib.cm_body_thing_bores(self.ptr, n, len(bores), (ctypes.c_double * max(1, 3 * len(bores)))(*[x for b in bores for x in b]), salvo or 1)
        return {k: (v[i] if m == 1 else list(v[i:i + 2])) if k != "fore" or v[6] else None for k, (i, m) in _THING.items()}

    def look(self, at=None):
        """A point of the world to look at without aiming at it, from now on. None: wherever the body likes."""
        if at is None:
            self.lib.cm_body_look(self.ptr, None)
        else:
            self._at[0], self._at[1], self._at[2] = at[0], at[1], at[2] if len(at) > 2 else 0.0
            self.lib.cm_body_look(self.ptr, self._at)

    def item(self):
        """The small thing in a hand: ``{"c": [x, y, z], "hand": 0 or 1, "kind": number}``, or None."""
        if not self.lib.cm_body_item(self.ptr, self._it):
            return None
        return {"c": list(self._it[:3]), "hand": int(self._it[3]), "kind": int(self._it[4])}

    def step_numbers(self, dt, numbers):
        """One step with the inputs as the 82 numbers themselves (a ctypes array of doubles)."""
        self._fresh = False
        return self.lib.cm_body_step(self.ptr, numbers, dt)

    def call(self, name, *args):
        """``enter_swim``, ``leave_swim``, ``enter_fly``, ``leave_fly``, ``enter_ladder`` (x, y0, spacing[, amp, freq,
        phase]), ``leave_ladder``, ``grab_ledge`` (x, y, z), ``place`` (x, z, heading), ``stand``, ``dismount``; on wings that
        are worn ``take_off`` and ``land``."""
        a = (ctypes.c_double * 16)(*(list(args) + [0.0] * 16)[:16])
        self._fresh = False
        return self.lib.cm_body_call(self.ptr, CALLS[name] if isinstance(name, str) else int(name), a)

    def mount(self, other):
        """On to ``other`` (a Body with a saddle): from then on step it first, then this one. False if it cannot be."""
        ok = bool(self.lib.cm_body_mount(self.ptr, other.ptr))
        if ok:
            self._kept.append(other)
        return ok

    # people: knocked down by a force and up again, over what lies about, on wings
    def _need_falls(self):
        if self._falls is None:
            self._falls = ctypes.create_string_buffer(self.lib.cm_body_falls_size() + 16)
            self.lib.cm_body_give_falls(self.ptr, ctypes.c_void_p((ctypes.addressof(self._falls) + 15) // 16 * 16))

    @staticmethod
    def _wish(to=None, way=None, pace=1.0, fetch=True):
        return [0.0 if to is None else 1.0, to or 0.0, float(_WAY[way]), pace, 1.0 if fetch else 0.0]

    def knock(self, push, at="chest", up=None, out=False, mass=0.0, steady=1.0, **rise):
        """A push of so many newton-seconds ``(x, y, z)``: for a person of 75 kg some 60 a shove in a crowd, 120 a real one,
        250 a tackle, 500 a car. ``at``: "chest", "head", "hips", "knees"; ``up``: he gets up again after lying still for so
        many seconds; ``out``: knocked out. ``rise``: to (the heading he ends with), way ("sit", "knees"), pace, fetch.
        Gives "sways", "steps", "staggers", "falls", or None."""
        self._need_falls()
        r = self.call(20, push[0], push[1], push[2], _AT[at], 1.0 if out else 0.0, mass, steady, -1.0 if up is None else up, *self._wish(**rise))
        return KNOCKED[max(r, 0)]

    def get_up(self, **rise):
        """Up from the ground, if he lies there: "sit" or "knees" (the way he takes), or None."""
        self._need_falls()
        return (None, "sit", "knees")[max(self.call(21, *self._wish(**rise)), 0)]

    def things(self, boxes=()):
        """What lies about: ``(x, z, deep, high, wide, yaw)`` each (at most 64). What a person sees he steps over or on to,
        what he does not see he trips over."""
        self._need_falls()
        self.lib.cm_body_things(self.ptr, len(boxes), (ctypes.c_double * max(1, 6 * len(boxes)))(*[c for b in boxes for c in b]))

    def slippery(self, places=()):
        """Places where the floor holds less: ``(x, z, radius, hold)`` each (at most 32); 0.25 wet tiles, 0.12 oil, 0.05 ice."""
        self._need_falls()
        self.lib.cm_body_floor(self.ptr, len(places), (ctypes.c_double * max(1, 4 * len(places)))(*[c for p in places for c in p]))

    def minds(self, heed=0.0, steady=1.0, up=None, way=None, pace=1.0, fetch=True):
        """How he goes about it: ``heed`` how often he sees a thing, and how careful he is on ice (0..1); ``steady`` 1 as people do."""
        self.lib.cm_body_minds(self.ptr, heed, steady, -1.0 if up is None else up, _WAY[way], pace, 1 if fetch else 0)

    def surface(self, points=None):
        """What he lies on: ``(part, x, y, z, r)`` each (c/clio_motion.h: cm_hull_point); None: the stand-in's own."""
        self._need_falls()
        n = -1 if points is None else len(points)
        return self.lib.cm_body_hull(self.ptr, n, (ctypes.c_double * max(1, 5 * n))(*[c for p in points or () for c in p]))

    def build(self, front=None, wide=0.0, hip=0.0, arm=0.0, top=0.0):
        """A model thicker than the stand-in: how far its chest reaches to the front and the sides, its hips, how thick a
        forearm is, how high the shoulders stand (metres). It holds things accordingly. None: as the stand-in."""
        self.lib.cm_body_bulk(self.ptr, None if front is None else (ctypes.c_double * 5)(front, wide, hip, arm, top))

    def head(self, pocket=None, nape=None, face=None):
        """Where such a model's head is, for aiming (js/model.js measures them): ``pocket`` how far in front the hollow of the right shoulder is, ``nape``
        where the neck begins (ahead, up) and how long it is, ``face`` where a line of sight passes the head (ahead, up, right). None: as the stand-in."""
        self.lib.cm_body_head(self.ptr, None if nape is None or face is None else (ctypes.c_double * 7)(-2.0 if pocket is None else pocket, *nape, *face))

    def props(self):
        """What is in the hands now: a dictionary each with ``kind``, ``o`` (its rear end), ``dir``, ``up``, ``work`` (how far back a fore-end that is
        worked is), ``load`` (the other hand has a round for it), ``flash`` and ``stow``."""
        from .body import PROPS
        v, kinds = (ctypes.c_double * 56)(), list(PROPS)
        return [{"kind": kinds[int(q[0])], "o": q[1:4], "dir": q[4:7], "up": q[7:10], "work": q[10], "load": q[11] > 0, "flash": q[12], "stow": q[13]}
                for q in (v[14 * i: 14 * i + 14] for i in range(self.lib.cm_body_props(self.ptr, v, 4)))]

    dropped = property(lambda self: self.lib.cm_body_lost(self.ptr))

    def happened(self):
        """What happened in the last step: a dictionary each, with ``type``, ``pos`` and what else belongs to it (leg, part,
        kind, hard in m/s, share of the weight, over, which of a pump and a scabbard is its way, last)."""
        v = (ctypes.c_double * (11 * 32))()
        n = self.lib.cm_body_happened(self.ptr, v, 32)
        return [{"type": EVENTS[int(v[11 * i]) - 1], "leg": int(v[11 * i + 1]), "part": (RODS if EVENTS[int(v[11 * i]) - 1] == "met" else PARTS)[int(v[11 * i + 2])], "kind": int(v[11 * i + 3]), "hard": v[11 * i + 4],
                 "share": v[11 * i + 5], "over": v[11 * i + 6], "pos": v[11 * i + 7: 11 * i + 10], "last": v[11 * i + 10]} for i in range(n)]

    def wear(self, kind=None, span=0.0):
        """A pair of wings, "bat", "dragon" or "feathers" (None: off), ``span`` metres from tip to tip (0: as fits). ``call("take_off")``
        and ``call("land")``; in the air ``speed``, ``steer`` and ``height`` as for any flier."""
        if self._wings is None:
            self._wings = ctypes.create_string_buffer(self.lib.cm_body_wings_size() + 16)
            self.lib.cm_body_give_wings(self.ptr, ctypes.c_void_p((ctypes.addressof(self._wings) + 15) // 16 * 16))
        self._sail = None
        return self.call(22, WINGS[kind], span) == 1

    def wings(self, frame=None):
        """The wings as they are now, or None: ``{"index", "color", "p": (right, left), "n": (right, left), "fingers", "joints"}``,
        corners and normals as arrays of floats, three to a corner (by ``frame`` as for ``points``)."""
        c = (ctypes.c_int * 4)()
        if self._wings is None or not self.lib.cm_body_wing_counts(self.ptr, c):
            return None
        n, m, F = c[0], c[1], ctypes.c_float
        if self._sail is None or self._sail["many"] != (n, m):
            ix, rgb = (ctypes.c_int * m)(), (F * (3 * n))()
            self.lib.cm_body_wing_look(self.ptr, ix, rgb)
            self._sail = {"many": (n, m), "index": list(ix), "color": array("f", rgb), "p": ((F * (3 * n))(), (F * (3 * n))()), "n": ((F * (3 * n))(), (F * (3 * n))()), "fingers": c[2],
                          "joints": ((ctypes.c_double * 45)(), (ctypes.c_double * 45)())}
        for side in (0, 1):
            self.lib.cm_body_wing(self.ptr, side, self._framed(frame), self._sail["p"][side], self._sail["n"][side], self._sail["joints"][side])
        return self._sail

    def _see(self):
        if not self._fresh:
            self.lib.cm_body_state(self.ptr, self._state)
            self._fresh = True
        return self._state

    x = property(lambda self: self._see()[0])
    z = property(lambda self: self._see()[1])
    heading = property(lambda self: self._see()[2])
    speed = property(lambda self: self._see()[3])
    height = property(lambda self: self._see()[4])
    mode = property(lambda self: MODES[int(self._see()[5])])
    still = property(lambda self: bool(self._see()[6]))

    def events(self):
        """The events since the last call, by name: ``["land", "land", "bite"]``."""
        self.lib.cm_body_events_n(self.ptr, self._ev, NEV)
        return [EVENTS[k] for k in range(NEV) for _ in range(self._ev[k])]

    def rig(self):
        return self.lib.cm_body_rig(self.ptr).decode("ascii")

    def joints(self):
        """Twelve numbers a joint (place, x, y, z axes), in the rig's order: a list."""
        n = self.lib.cm_body_joints(self.ptr, self._nums)
        if n < 0:
            raise ValueError("the pose fits no rig")
        return self._nums[:12 * n]

    def moves(self):
        """Sixteen numbers a joint: its move from the template pose (glTF's axes, column after column)."""
        n = self.lib.cm_body_moves(self.ptr, self._nums)
        if n < 0:
            raise ValueError("the pose fits no rig")
        return self._nums[:16 * n]

    def joint_names(self):
        """The names of the joints of the rig the pose is on, in the rig's order."""
        n = self.lib.cm_body_joints(self.ptr, self._nums)
        return [self.lib.cm_body_joint_name(self.ptr, j).decode("ascii") for j in range(max(n, 0))]

    def joint_parents(self):
        """Each joint's parent's number (-1: none)."""
        n = self.lib.cm_body_joints(self.ptr, self._nums)
        return [self.lib.cm_body_joint_parent(self.ptr, j) for j in range(max(n, 0))]

    def rest(self):
        """The joints in the template pose: twelve numbers each, as joints() gives them."""
        n = self.lib.cm_body_rest(self.ptr, self._nums)
        if n < 0:
            raise ValueError("the pose fits no rig")
        return self._nums[:12 * n]

    def capsules(self):
        """The stand-in model's solid parts in the template pose: (joint, a, b, radius, colour) each, the ends in
        glTF's axes (a ball has them the same), the colour 0xRRGGBB.  Moved by its joint's move, a part is where the
        pose has it: collision shapes for an engine's cloth, or a model to look at."""
        n = self.lib.cm_body_capsules(self.ptr, self._nums)
        if n < 0:
            raise ValueError("the pose fits no rig")
        v = self._nums
        return [(int(v[9 * i]), v[9 * i + 1: 9 * i + 4], v[9 * i + 4: 9 * i + 7], v[9 * i + 7], int(v[9 * i + 8])) for i in range(n)]

    def _into(self, what, n):
        out = self._out.get(id(what))
        if out is None or out[0] is not what:
            flat = array("d", bytes(24 * n))
            out = self._out[id(what)] = (what, flat, (ctypes.c_double * (3 * n)).from_buffer(flat))
        return out[1], out[2]

    def _framed(self, frame):
        if frame is None:
            return None
        self._frame[:] = frame
        return self._frame

    def points(self, bound, frame=None):
        """A bound model's corners as they are now: an ``array('d')`` of three numbers each, in the pose's axes - or
        ``frame``'s (twelve numbers: three rows of a matrix, then an offset) times each. The same array is written
        again by the next call for this model: take what is wanted from it before."""
        flat, buf = self._into(bound, bound.n)
        if self.lib.cm_body_points(self.ptr, bound.n, bound.joint, bound.local, self._framed(frame), buf) < 0:
            raise ValueError("the model is not this body's rig's")
        return flat

    def skin(self, skin, frame=None):
        """A skin's corners as they are now (as ``points``), from glTF's axes."""
        flat, buf = self._into(skin, skin.n)
        if self.lib.cm_body_skin(self.ptr, skin.n, skin.rest, skin.count, skin.joint, skin.weight, self._framed(frame), buf) < 0:
            raise ValueError("the pose fits no rig")
        return flat


def speed_of(character="hyena", steps=20000):
    """Whole steps a second for a walking body, in the library and in Python: ``(library, python)``."""
    import time
    from . import STYLE, characters, create_state, step
    ch = characters()[character]
    b = Body(character)
    b.step(1 / 60, {"speed": 1.2, "armed": True})
    t = time.perf_counter()
    for _ in range(steps):
        b.step(1 / 60)
    fast = steps / (time.perf_counter() - t)

    def flat(x, z):
        return 0.0
    S, inp, n = create_state(ch, flat), {"speed": 1.2, "armed": True}, max(200, steps // 40)
    t = time.perf_counter()
    for _ in range(n):
        step(S, ch, inp, STYLE, flat, 1 / 60)
        del S.events[:]
    return fast, n / (time.perf_counter() - t)


if __name__ == "__main__":
    print(status())
    if load():
        print("a walking hyena: %.0f steps a second in the library, %.0f in Python" % speed_of())

