# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""CLIo Motion in Python, stage 2: the ground step.

Where the feet go and what the hips do: speed and turning, travel in any direction, the gait, foot planning with
feet planted in the world, jumps and pounces, body height and pitch over uneven ground, and the legs' inverse
kinematics.  A port of ``stepGround`` in js/core.js, kept statement for statement so that it gives the same
numbers; checked against the replays in spec/ground/.

    S = create_state(ch, terrain)
    pose = step_ground(S, ch, {"speed": 1.4, "steer": 0.3}, STYLE, terrain, 1 / 60)

``terrain(x, z)`` is the ground height at a point of the world.  ``pose`` holds ``root``, ``pitch``, ``heading`` and
``legs`` (hip, knee, ankle, ball, heel, toe, planted, target, side), with points in world coordinates.  The upper
body (spine, arms, head, tail, weapons) is stage 3.
"""
from __future__ import annotations

import math

from . import blades, people, weight
from .kernel import G, TAU, Spring, clamp, decay, ease, frac, gait_params, idle_noise, idle_period, ik2, lerp, smooth, wrap_pi

FALL = 0.5        # a drop deeper than this part of a leg is fallen down, not stepped
CLEAR = 0.15      # a face higher than this part of a leg is not cleared
TIPTOE = 0.6

STYLE = {"bounce": 1.0, "stride": 1.0, "arm": 1.0, "lean": 1.0, "step": 1.0, "snap": 0.3, "still": 0.0, "life": 0.0, "stairs": 1.0, "weight": 0.0, "ease": 0.0}


class Swing:
    """A foot in the air on its way to its next place."""
    __slots__ = ("air", "s", "manual", "rate", "start", "alpha0", "tx", "ty", "tz", "psi0", "early", "start_w", "t_rem", "z0", "roll0", "on", "tread", "hold", "from_", "off", "off_a", "was", "shy", "to")

    def __init__(self, start, alpha0, manual=False, rate=0.0, psi0=0.0, air=False, early=False, tx=None, ty=None, tz=None, roll0=0.0, on=0.0):
        self.roll0 = roll0
        self.on = on
        self.air = air
        self.s = 0.0
        self.manual = manual
        self.rate = rate
        self.start = start
        self.alpha0 = alpha0
        self.tx = tx
        self.ty = ty
        self.tz = tz
        self.z0 = None
        self.tread = None
        self.hold = (0.0, 0.0)
        self.psi0 = psi0
        self.from_ = self.off = None                        # where the foot was when the step changed its mind; what that is beside the new way
        self.off_a = 0.0
        self.was = self.shy = None                          # (a step meant for standing, when he sets off in the middle of it)
        self.to = None                                      # where a guard or a blow has sent it
        self.early = early
        self.start_w = None
        self.t_rem = 0.0


class Leg:
    __slots__ = ("ball", "swing", "alpha", "strike", "join", "slope", "fwd", "drop", "ref_y", "w", "hd", "psi", "over", "behind", "roll", "turn", "up")

    def __init__(self, ball, ref_y):
        self.ball = ball
        self.swing = None
        self.alpha = 0.0
        self.strike = Spring()
        self.join = None
        self.slope = 0.0
        self.up = 0.0                                       # how much further the heel is up than the step has it, in a stance or on his toes
        self.fwd = 0.0
        self.drop = 0.0
        self.ref_y = ref_y
        self.w = None
        self.hd = 0.0
        self.psi = 0.0
        self.over = 0.0
        self.behind = 0.0
        self.roll = 0.0
        self.turn = 0.0


class Jump:
    __slots__ = ("stage", "t", "vy", "y", "v0", "phi", "landed", "pounce", "vx", "struck", "acc", "top", "bumped", "fell")

    def __init__(self, v0, pounce=False, vx=0.0):
        self.stage = "prep"
        self.t = 0.0
        self.vy = 0.0
        self.y = 0.0
        self.v0 = v0
        self.phi = 0.0
        self.landed = False
        self.pounce = pounce
        self.vx = vx
        self.struck = False
        self.acc = 0.0
        self.top = 0.0
        self.bumped = False
        self.fell = False


class State:
    """Everything a character carries from one step to the next."""

    def __init__(self, ch, terrain):
        g0 = terrain(0.0, 0.0)
        self.t = 0.0
        self.x = 0.0
        self.y = g0 + ch["rootHeight"]
        self.v = 0.0
        self.a = 0.0
        self.phase = 0.0
        self.run = 0.0
        self.run_want = False
        self.gal = 0.0
        self.gal_want = False
        self.standing = True
        self.crouch = 0.0
        self.crouch_v = 0.0
        self.manner = None                                  # how somebody goes about walking (weight.manner)
        self.load = None                                    # what he carries, as it is felt; where it was at the last step
        self.had = None
        self.recoil = None                                  # a shot, as it goes through him, and how he stands to it (weight.py)
        self.now = 0.0                                      # how long it has been stepped
        self.eased = None                                   # easing (eased.py), and the pose as the rules have it
        self.raw = None
        self.g_ref = Spring(g0)
        self.pitch = Spring()
        self.reach_drop = 0.0
        self.pack = Spring()
        self.pack_vy = 0.0
        self.last_y = g0 + ch["rootHeight"]
        self.mode = "ground"
        self.events = []
        self.stats = None
        self.pose = None
        self.jump = None
        self.hop = Spring()
        self.air_b = 0.0
        self.idle_t = 0.0
        self.px = 0.0
        self.pz = 0.0
        self.h = 0.0
        self.om = 0.0
        self.kv = [0.0, 0.0]
        self.bank = Spring()
        self.side = Spring()
        self.lean = Spring()
        self.rise = Spring()
        self.flinch = Spring()
        self.flinch_dir = -1
        self.vl = None
        self.tv = [1.0, 0.0]
        self.mv = [0.0, 0.0]
        self.lag = 0.0
        # set by the upper body's actions (stage 3); at rest here
        self.guard = Spring()
        self.stance = Spring()
        self.carry = None
        self.act = None
        self.act_crouch = 0.0
        self.act_back = 0.0
        self.bl = blades.Blow(Spring)                       # what a blow does to hips and feet (blades.py)
        # a small thing in one hand; up on the toes and a hop for one out of reach; out of a hard landing; stopped by a face
        self.item = None
        self.act_rise = 0.0
        self.hop_want = 0.0
        self.brace = Spring()
        self.brace_h = 0.0
        self.stun = 0.0
        self.faced = False
        # a person's own ways, what differs from step to step, where the eyes are, which leg is rested on (people.py)
        self.stride_k = 1.0
        self.tread = people.Tread()
        self.aim_k = 0.0
        self.aim_up, self.back, self.hold, self.spent = 0.0, Spring(), None, False      # how high or low it is aimed, the back's part of that; how a gun for the shoulder is held; a fired case is still in it
        self.tall = 0.0
        self.wade = 0.0
        self.swim = None
        self.worm = None
        self.blob = None
        self.water = None                                   # the water's surface, for this step: f(x, z) in the world -> height or None
        # the upper body: aim, weapons, actions (stage 3)
        mount = ch.get("mount") or {}
        self.aim = Spring()
        self.twist = Spring()
        self.armed = Spring(1.0)
        self.draw_q = 1.0                                   # how far a blade is drawn (blades.py)
        self.tool_up, self.tool_lies = 0.0, None            # how far a tool is on his shoulder; how it lies on its way off his back (tools.py)
        self.kick = [Spring(), Spring()]
        self.flash = [0.0, 0.0]
        self.cool = 0.0
        self.gun = 0
        self.bore, self.shot = [0, 0], [0, 0]               # of a gun with several barrels: the one that is next, and the one the last shot went through
        self.kit = mount.get("kit")
        self.ammo = None
        self.block = Spring()
        self.ac_tw = 0.0
        self.ho_rel = [None, None]
        self.jaw = Spring()
        self.chains = {}
        self.ink_t = 0.0
        # off the ground (stage 4)
        self.swim = None
        self.fly = None
        self.lad = None
        self.ladder = None
        self.lad_frame = None
        self.ledge = None
        self.rag = None
        self.ride = None
        self.local = None
        more = people.EASY * ch["tall"] if ch.get("human") else 0
        self.legs = [Leg([l["rest"][0] + more, terrain(l["rest"][0] + more, 0.0), l["rest"][1]], g0) for l in ch["legs"]]
        people.set_seed(self, 0)                          # (after the legs: each has a rhythm of its own)


def create_state(ch, terrain):
    S = State(ch, terrain)
    if ch.get("fish"):                                      # a fish starts in the water, a length and a half above the bottom
        S.mode = "swim"
        S.y = S.last_y = terrain(0.0, 0.0) + 1.5 * ch["L"]
    return S


def foot_clear(ch):
    """How close two feet of one body may come: ch.clear, or twice the leg's thickness at the foot and a little."""
    if ch.get("clear") is not None:
        return ch["clear"]
    return 2 * ch["thick"] + 0.02 * ch["L"] if ch.get("thick") else 0.11 * ch["L"]


_ROOM = {}


def leg_room(ch):
    """The room a foot has, for a body with three or more legs on a side (None for the others): the least distance
    between the places of two neighbouring feet of one side, less the feet themselves; how far the furthest foot is
    from the middle; and how many sets of feet step one after another when it turns on the spot."""
    key = id(ch)
    if key in _ROOM:
        return _ROOM[key][1]
    cl = ch["legs"]
    n = len(cl)
    side = [0, 0]
    for l in cl:
        side[0 if l["side"] > 0 else 1] += 1
    room = None
    if max(side) >= 3:
        gap, far = 1e9, 0.0
        for i in range(n):
            a = cl[i]["rest"]
            far = max(far, math.sqrt(a[0] * a[0] + a[1] * a[1]))
            for j in range(i + 1, n):
                if cl[j]["side"] == cl[i]["side"]:
                    b = cl[j]["rest"]
                    d = math.sqrt((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]))
                    if d < gap:
                        gap = d
        ph = (ch["gait"].get("run") or ch["gait"]["walk"])["phases"]
        sets = 0
        for i in range(n):
            for j in range(i):
                if abs(wrap_pi(TAU * (ph[i] - ph[j]))) <= 0.1:
                    break
            else:
                sets += 1
        room = {"gap": gap, "far": far, "travel": max(gap - foot_clear(ch), 0.3 * gap), "sets": sets}
    _ROOM[key] = (ch, room)
    return room


def gait_room(ch, S, gp, dz_a):
    """Room for the feet: shorter, quicker steps going sideways, turning tightly, and for many-legged bodies, so
    that no leg has to cross another (see the reference)."""
    period, duty = gp["period"], gp["duty"]
    if dz_a > 1e-6:
        zr = 1e9
        for l in ch["legs"]:
            zr = min(zr, abs(l["attach"][2]) + 0.4 * (l["upper"] + l["lower"]) - 0.5 * foot_clear(ch))
        period = min(period, zr / (duty * S.v * dz_a + 1e-9))
    if abs(S.om) > 1e-6:
        period = min(period, 0.45 / (duty * abs(S.om)))
    room = leg_room(ch)
    if room:
        period = min(period, room["travel"] / (duty * (S.v + abs(S.om) * room["far"]) + 1e-9))
    if period >= gp["period"]:
        return
    gp["period"] = period
    gp["stride"] = S.v * period
    q4 = min(gp["stride"] / 4, 0.8 * gp["Leff"])
    Ts = period / 2
    gp["Aw"] = 0.3 * (gp["Leff"] - math.sqrt(gp["Leff"] * gp["Leff"] - q4 * q4))
    gp["Ar"] = min(G * Ts * Ts / (TAU * TAU) * (1 + 2 * max(0, 0.5 - duty)), 0.09 * gp["Leff"])


def float_depth(ch):
    """How deep the water has to be for a swimmer to come off its feet: up to the collarbone."""
    return ch["rootHeight"] + 0.72 * ch["torso"]["len"]


def water_at(S, x, z):
    w = S.water(x, z) if S.water else None
    return -1e9 if w is None else w


DIR_KEYS = frozenset(("gaze", "look", "hside", "u", "f", "dir", "axis", "up", "side", "t1", "t2"))


def pose_to_world(o, fr, key=None):
    """A pose worked out in the body's frame, in the world: points are moved and turned, directions only turned.
    fr: (the body's local x, its place px, pz, cos and sin of its heading)."""
    if isinstance(o, list):
        if len(o) == 3 and isinstance(o[0], (int, float)) and not isinstance(o[0], bool):
            if key in DIR_KEYS:
                return [o[0] * fr[3] - o[2] * fr[4], o[1], o[0] * fr[4] + o[2] * fr[3]]
            x, z = o[0] - fr[0], o[2]
            return [fr[1] + x * fr[3] - z * fr[4], o[1], fr[2] + x * fr[4] + z * fr[3]]
        return [pose_to_world(v, fr, key) for v in o]
    if isinstance(o, dict):
        return {k: pose_to_world(v, fr, k) for k, v in o.items()}
    return o


def _slope_at(terrain, x, w):
    """The slope under a foot; across the edge of a step there is none: the foot is flat on one side of it."""
    a, b = terrain(x + w), terrain(x - w)
    d = a - b
    return 0.0 if abs(d) > 2 * w or (abs(d) > 0.25 * w and abs(terrain(x) - 0.5 * (a + b)) > 0.45 * abs(d)) else clamp(math.atan2(d, 2 * w), -0.45, 0.45)


def _tilt(lg):
    """A foot that leaves the ground is tilted as it stood there: with the ground."""
    lg.alpha = lg.alpha - lg.slope + lg.up
    lg.slope = lg.up = 0.0
    return lg.alpha


def _heel_give(an, heel, b, hip, r):
    """A foot on the ground that its leg cannot quite reach: the heel comes up round the ball, until the ankle is r from the hip or as far
    as it goes (0.5 radians).  The ball and the toes stay where they stand."""
    fx, fz = b[0] - an[0], b[2] - an[2]
    fl = math.sqrt(fx * fx + fz * fz)
    if fl < 1e-6:
        return an, heel
    fx, fz = fx / fl, fz / fl
    gx, gy, gz, ax, ay = hip[0] - b[0], hip[1] - b[1], hip[2] - b[2], -fl, an[1] - b[1]
    hx = gx * fx + gz * fz
    ra, rh, phi = math.sqrt(ax * ax + ay * ay), math.sqrt(hx * hx + gy * gy), math.atan2(ay * hx - ax * gy, ax * hx + ay * gy)
    if phi <= 0 or rh < 1e-6:
        return an, heel
    t = min(phi - math.acos(clamp((ra * ra + gx * gx + gy * gy + gz * gz - r * r) / (2 * ra * rh), -1, 1)), 0.5)
    if t <= 0:
        return an, heel
    c, s = math.cos(t), math.sin(t)

    def up(p):
        u, v = (p[0] - b[0]) * fx + (p[2] - b[2]) * fz, p[1] - b[1]
        w = u * c + v * s
        return [p[0] + (w - u) * fx, b[1] + v * c - u * s, p[2] + (w - u) * fz]
    return up(an), up(heel)


def heel_down(a, w):
    """How far the toes are up (radians; 0 if they are not), and in the air (w) coming on by degrees, so that the foot is not jerked up by the heel."""
    return max(a, 0) if a >= w else 0 if a <= -w else (a + w) * (a + w) / (4 * w)


def step_ground(S, ch, inp, st, terrain_w, dt, upper=None):
    """One step of the legs and hips.  ``upper`` is the upper-body function of stage 3 (see body.py); without it
    the pose holds the root and the legs only."""
    L = ch["L"]
    cl = ch["legs"]
    S.t += dt
    Tn0 = TAU * math.sqrt(L / G)
    # steering: a turn rate, limited by sideways grip at speed and by how fast the feet can shuffle on the spot
    heading = inp.get("heading")
    he = wrap_pi(heading - S.h) if heading is not None else 0.0
    om_spot = 5 / Tn0 * clamp(1.8 - (S.lag or 0) / 0.2, 0.2, 1) * clamp(1 - S.v / (0.5 * math.sqrt(G * L)), 0, 1)
    room_t = leg_room(ch)
    if room_t:                                              # many feet: no faster than they can all be brought round without crossing
        om_spot = min(om_spot, room_t["travel"] / (room_t["far"] * room_t["sets"] * 0.17 * Tn0))
    om_max = max(om_spot, min(0.35 * G / S.v, S.v / (1.1 * L)) if S.v > 0.01 else 0) * clamp(1 - S.reach_drop / (0.05 * L), 0.1, 1)
    om_t = clamp(he * 6, -om_max, om_max) if heading is not None else clamp(inp.get("steer") or 0, -1, 1) * om_max
    if S.load:
        om_t /= 1 + 0.8 * S.load.q
    if S.jump and S.jump.stage == "air":
        om_t = S.om
    S.om += (om_t - S.om) * decay(16 / Tn0, dt)
    S.h = wrap_pi(S.h + S.om * dt)
    hc, hs = math.cos(S.h), math.sin(S.h)

    def to_w(p):
        x, z = p[0] - S.x, p[2]
        return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]

    def to_l(p):
        x, z = p[0] - S.px, p[2] - S.pz
        return [S.x + x * hc + z * hs, p[1], -x * hs + z * hc]

    def terrain(lx, lz=0.0):        # ground height under a point given in the body's frame
        return terrain_w(S.px + (lx - S.x) * hc - lz * hs, S.pz + (lx - S.x) * hs + lz * hc)

    # Water. Wading costs speed - a little to the ankles, most of it to the chest - and takes the weight off the
    # legs. A body that swims (ch.swim) floats off its feet where the water is deep enough; one that does not walks
    # on the bottom.
    wy = water_at(S, S.px, S.pz)
    wd = max(0, wy - terrain(S.x, 0))
    wade = clamp(wd / (1.2 * ch["rootHeight"]), 0, 1)
    wk = math.sqrt(wade)
    S.wade += (wade - S.wade) * decay(8, dt)
    if ch.get("swim") and S.mode == "ground" and wd > float_depth(ch) and (not S.jump or S.jump.stage != "air" or S.jump.y - 0.5 * ch["rootHeight"] < wy):
        from .water import step_swim_body, to_swim
        in_air = bool(S.jump and S.jump.stage == "air")
        to_swim(S, ch, terrain_w, S.jump.vy if in_air else 0, S.jump.y if in_air else S.y)
        S.t -= dt
        return step_swim_body(S, ch, inp, st, terrain_w, dt)
    # a blow that does not floor the body: it slides, the torso snaps away, the knees give
    hit = inp.get("hit")
    if hit:
        hi = blades.jolted(S, hit)
        hz = hi[2] if len(hi) > 2 else 0.0
        kq = math.sqrt(L / 0.92)
        hf = hi[0] * hc + hz * hs
        hlat = -hi[0] * hs + hz * hc
        hm = math.sqrt(hf * hf + hlat * hlat)
        S.kv[0] += 0.6 * kq * hi[0]
        S.kv[1] += 0.6 * kq * hz
        S.lean.v += 7 * hf / kq
        S.hop.v -= 1.1 * hm * kq
        S.side.v += 1.2 * hlat * kq
        S.rise.v += 8 * hm
        S.flinch.v += 16 * hm
        S.flinch_dir = -1 if hf < 0 else 1
        S.events.append({"type": "hit", "on": hit["on"]} if hit.get("on") else {"type": "hit"})
    cr_t, cr_w = max(clamp(inp.get("crouch") or 0, 0, 1), S.act_crouch or 0, 0.24 * S.recoil.q.x if S.recoil else 0), 28 / Tn0
    S.crouch_v += (cr_w * cr_w * (cr_t - S.crouch) - 2 * cr_w * S.crouch_v) * dt
    S.crouch = max(S.crouch + S.crouch_v * dt, 0)
    W = S.manner or weight.PLAIN
    LD = weight.feel_load(S, ch, st, dt) if (st.get("weight") or 0) > 0 and ch.get("human") else None
    if LD is None:
        S.load = None
    LQ = LD.q if LD else 0
    vT = clamp(inp.get("speed") or 0, 0, ch["vmax"] * (1 - 0.65 * min(S.crouch, 1)) * (1 - 0.45 * min(LQ, 1)))
    if S.stun > 0:                                          # getting up out of a hard landing
        S.stun -= dt
        vT = 0.0
    if wade > 0:
        vT = min(vT, ch["vmax"] * (1 - 0.88 * wk))
    if S.carry:
        vT = 0 if S.act else min(vT, 0.62 * math.sqrt(G * L))
    from .body import held_kit                         # (the body module is built on this one)
    kit_now = held_kit(S, ch)
    if kit_now and kit_now.get("pace") and S.armed.x > 0.5:    # nor is a case on wheels run with
        vT = min(vT, kit_now["pace"] * math.sqrt(G * L))
    if LD and LD.hands > 9:                                 # (nor with a heavy gun)
        vT = min(vT, lerp(ch["vmax"], math.sqrt(9 / LD.hands) * 1.1 * math.sqrt(G * L), st["weight"]))
    if heading is not None:
        vT *= clamp(1.5 - abs(he) / 0.8, 0, 1)             # brake for a sharp turn, pivot, then go
    Tr, going_down = S.tread, 0.0
    st_stairs = st.get("stairs")
    stairs = (1.0 if st_stairs is None else st_stairs) if ch.get("human") and not inp.get("dir") and not S.vl else 0.0
    if stairs > 0:
        v0 = math.sqrt(G * L)
        there = 1.0 if Tr.deep > 0 and S.v > 0.02 and not S.jump and abs(S.om) < 1.2 else 0.0
        Tr.on += (there - Tr.on) * decay((14 if there else 7) / Tn0, dt)
        hurry = Tr.way > 0 and vT > 0.55 * v0
        quick = (3.0 if hurry else lerp(2.1, 4.2, clamp((vT / v0 - 0.45) / 0.8, 0, 1))) * (0.9 if Tr.way > 0 else 1) * math.sqrt(0.92 / L)
        Tr.many = max(1, math.floor((0.62 if hurry else 0.31) * L / Tr.deep + 0.5)) if Tr.deep > 0 else 1
        if Tr.on > 0.01 and Tr.deep > 0:
            vT = lerp(vT, min(vT, Tr.many * Tr.deep * quick), Tr.on * stairs)
        going_down = clamp(-Tr.slope / 0.5, 0, 1) * stairs * smooth(0.02, 0.25, S.v / v0)
        Tr.push += (0.35 * going_down * S.v - Tr.push) * decay(0.8 if going_down * 0.35 * S.v > Tr.push else 1.0, dt)
        if vT > 0:
            vT += min(Tr.push, max(4.1 * math.sqrt(0.92 / L) * Tr.many * Tr.deep - vT, 0)) if Tr.on > 0.5 and Tr.deep > 0 else Tr.push
        else:
            vT = 0.0
    a_max = (0.4 if vT > S.v else 0.65 * (1 - 0.85 * going_down)) * G
    if S.jump and S.jump.pounce and S.jump.stage == "land":
        a_max = 1.3 * G                                     # dig in after a pounce
    if S.stun > 0:
        a_max = (0.65 + 0.9 * S.brace_h) * G                # and after coming down hard
    a_max /= 1 + LQ
    if wade > 0:                                            # water holds a body back, and stops it sooner
        a_max *= 1 - 0.55 * wade if vT > S.v else 1 + 1.5 * wade
    dv = clamp(vT - S.v, -a_max * dt, a_max * dt)
    dx, dz = 1.0, 0.0
    if S.jump and S.jump.stage == "air":
        dv = 0.0                                            # no steering in the air
    d_in = inp.get("dir") or 0
    if d_in or S.vl:
        # travel in any direction while facing another: the velocity is steered as a vector
        cA, sA = math.cos(d_in), math.sin(d_in)
        vK = 1 - 0.62 * sA * sA - (0.5 * cA * cA if cA < 0 else 0)
        if not S.vl:
            S.vl = [S.v, 0.0]
        tvx = vT * vK * cA - S.vl[0]
        tvz = vT * vK * sA - S.vl[1]
        tl = math.sqrt(tvx * tvx + tvz * tvz)
        am = 0.55 * G * dt
        if not (S.jump and S.jump.stage == "air"):
            if tl > am:
                tvx *= am / tl
                tvz *= am / tl
            S.vl[0] += tvx
            S.vl[1] += tvz
        nv = math.sqrt(S.vl[0] * S.vl[0] + S.vl[1] * S.vl[1])
        dv = nv - S.v
        if nv > 1e-3:
            S.tv = [S.vl[0] / nv, S.vl[1] / nv]
        dx, dz = S.tv[0], S.tv[1]
        if not d_in and abs(S.vl[1]) < 1e-4 and S.vl[0] >= 0 and tl < 1e-6:
            S.vl = None                                     # going straight ahead again
            dx, dz = 1.0, 0.0
    S.a += (dv / dt - S.a) * decay(30 / Tn0, dt)
    S.v += dv
    gp = gait_params(ch, S, S.v, S.crouch, st["stride"], dt)
    gait_room(ch, S, gp, abs(dz))
    people.beat(ch, S, gp, (st.get("life") or 0) * W["own"], dt)
    if LQ > 0:
        gp["duty"] = min(gp["duty"] + 0.06 * min(LQ, 1) * (1 - gp["run"]), 0.8)
    if Tr.on > 0.01 and Tr.deep > 0:
        gp["stride"] = lerp(gp["stride"], 2 * Tr.many * Tr.deep, Tr.on * stairs)
        gp["period"] = max(gp["stride"] / max(S.v, 1e-4), 0.25 * gp["Tn"])
        gp["stride"] = gp["period"] * S.v
    fall = FALL * L * (1 + 0.9 * Tr.on * stairs)            # (on stairs the body is always some way above or below the next tread)
    duty, period, phases = gp["duty"], gp["period"], gp["phases"]
    # jump: crouch (prep), leave the ground on a ballistic arc (air), absorb the landing with a spring (land)
    J = S.jump
    n = len(S.legs)
    # jump: True for a full jump, or a number (0.3 to 1) for that part of the full height
    jmp = inp.get("jump")
    if jmp and not J and ch.get("jumpH") and not S.carry and not (S.act and S.act.get("name") != "reload"):
        J = S.jump = Jump(math.sqrt(2 * G * ch["jumpH"] * L * (1 if jmp is True or jmp == 1 else clamp(jmp, 0.3, 1)) * (1 - 0.85 * wade)))
    if S.hop_want:                                          # a hop, to reach something overhead: no higher than it has to be
        if not J and ch.get("jumpH"):
            J = S.jump = Jump(math.sqrt(2 * G * S.hop_want))
        S.hop_want = 0.0
    pounce = inp.get("pounce")
    if pounce is not None and pounce is not False and not J and ch.get("beast") and not S.act:
        # a leap onto something: a flat arc along the heading, far enough to bring the jaws down on the target
        tgt = pounce.get("target") if isinstance(pounce, dict) else None
        pt0 = to_l([tgt[0], tgt[1], tgt[2] if len(tgt) > 2 else 0.0]) if tgt else [S.x + 3.4 * L, 0.0, 0.0]
        pdist = clamp(pt0[0] - S.x - 1.3 * L - S.v * (0.11 * Tn0 + 0.12), 1.2 * L, 5.5 * L)
        pv0 = math.sqrt(0.3 * G * pdist)
        J = S.jump = Jump(pv0, True, pdist * G / (2 * pv0))
    if J:
        J.t += dt
        if J.stage == "prep" and J.t > 0.11 * Tn0:
            # push off: constant thrust over the crouch depth, so take-off speed is reached at standing height
            J.stage = "push"
            J.t = 0.0
            J.acc = J.v0 * J.v0 / (2 * max(-S.hop.x, 0.05 * L))
            S.hop.v = 0.0
        if J.stage == "push" and S.hop.x >= 0:
            J.stage = "air"
            J.t = 0.0
            # the take-off speed belongs to standing height: what the last step went past it is taken off
            J.vy = math.sqrt(max(J.v0 * J.v0 - 2 * G * (S.y - S.g_ref.x - ch["rootHeight"] if ch.get("human") else max(S.hop.x, 0)), 0.25 * J.v0 * J.v0))
            J.y = J.top = S.y
            S.reach_drop = 0.0
            if J.pounce:
                S.v = max(S.v, J.vx)
                S.a = 0.0
            J.phi = frac(0.02 - phases[0] + 1)             # the stride phase to land in
            for lg in S.legs:
                lg.swing = Swing(list(lg.ball), _tilt(lg), manual=True, air=True, tx=lg.ball[0], ty=lg.ball[1])
            S.events.append({"type": "jump"})
    # the ground under the body: the mean of what is under its feet's places - or, where an edge runs under the
    # body, the highest of them: it stands on what holds it up
    gl, mr, g_hi, g_lo = 0.0, 0.0, -1e9, 1e9
    for i in range(n):
        gk = terrain(S.x + cl[i]["rest"][0])
        gl += gk
        g_hi = max(g_hi, gk)
        g_lo = min(g_lo, gk)
        mr += cl[i]["rest"][0]
    gl /= n
    mr /= n
    if g_hi - g_lo > CLEAR * L:
        gl = g_hi
    if not (J and J.stage == "air") and ch.get("jumpH") and S.v > 0 and dx > 0 and S.mode == "ground":
        # a face too high to step up onto stops the body; the 'bump' event says where its top edge is
        fx0 = S.x + mr
        fx1 = fx0 + 0.2 * L + S.v * dt
        gF = terrain(fx1)
        if gF - S.g_ref.x > FALL * L and gF - gl > FALL * L:
            for _ in range(12):
                fm = 0.5 * (fx0 + fx1)
                if terrain(fm) - S.g_ref.x > FALL * L:
                    fx1 = fm
                else:
                    fx0 = fm
            if not S.faced:
                S.faced = True
                wf = to_w([fx1, gF, 0.0])
                S.events.append({"type": "bump", "x": wf[0], "y": gF, "z": wf[2], "over": gF - S.g_ref.x, "v": S.v})
            S.v = 0.0
            S.a = 0.0
            if S.vl:
                S.vl = [0.0, 0.0]
        elif not (terrain(fx0 + 0.4 * L) - S.g_ref.x > FALL * L):
            S.faced = False
    if not (J and J.stage == "air") and ch.get("jumpH") and S.g_ref.x - gl > fall:
        # the ground has gone from under the body (walked, run or pushed off an edge): it falls, on the arc its speed gives
        J = S.jump = Jump(math.sqrt(2 * G * ch["jumpH"] * L))
        J.stage = "air"
        J.y = J.top = S.y
        J.phi = frac(0.02 - phases[0] + 1)
        J.fell = True
        S.reach_drop = 0.0
        S.hop.x = S.hop.v = 0.0
        for lg in S.legs:
            lg.swing = Swing(list(lg.ball), _tilt(lg), manual=True, air=True, tx=lg.ball[0], ty=lg.ball[1])
        S.events.append({"type": "fall"})
    air = bool(J) and J.stage == "air"
    if air:
        J.y += J.vy * dt - 0.5 * G * dt * dt                # the arc exactly, whatever the step
        J.vy -= G * dt
        J.top = max(J.top, J.y)
        # a face in the way: what is just ahead stands higher than the feet can clear. The body stops against it and drops.
        feet_y = J.y - ch["rootHeight"]
        bx0 = S.x + mr
        bx1 = bx0 + 0.2 * L + S.v * dt
        gA = terrain(bx1)
        if S.v > 0 and dx > 0 and gA - feet_y > CLEAR * L and gA - gl > CLEAR * L:
            for _ in range(12):
                bm = 0.5 * (bx0 + bx1)
                if terrain(bm) - feet_y > CLEAR * L:
                    bx1 = bm
                else:
                    bx0 = bm
            if not J.bumped:
                J.bumped = S.faced = True
                wb = to_w([bx1, gA, 0.0])
                S.events.append({"type": "bump", "x": wb[0], "y": gA, "z": wb[2], "over": gA - feet_y, "v": S.v})
            S.v = 0.0
            S.a = 0.0
            if S.vl:
                S.vl = [0.0, 0.0]
        if J.vy < 0 and J.y <= gl + ch["rootHeight"] * (1 - ch["crouchDrop"] * S.crouch):
            J.stage = "land"
            J.t = 0.0
            J.landed = True
            air = False
            S.g_ref.x = gl
            S.g_ref.v = 0.0
            S.phase = J.phi
            # how hard it lands: 0 up to the speed of coming down from one and a half jumps, 1 from three body lengths
            vi = -J.vy
            vs = math.sqrt(2 * G * (1.5 * ch["jumpH"] * L + (0.14 if ch.get("human") else 0)))
            vh = math.sqrt(2 * G * 3 * L)
            hard = clamp((vi - vs) / (vh - vs), 0, 1.5) * (1 - 0.8 * wade)      # water takes most of a landing
            if wd > 0.05 * L:
                S.events.append({"type": "splash", "pos": to_w([S.x, wy, 0]), "v": vi, "depth": wd})
            S.brace_h = min(hard, 1)
            S.stun = (0.10 + 0.22 * S.brace_h) * Tn0 if hard > 0 else 0.0
            S.events.append({"type": "impact", "v": vi, "drop": J.top - J.y, "hard": hard})
            for i in range(n):
                lg = S.legs[i]
                lx = lg.ball[0]
                ly = terrain(lx)
                if abs(ly - gl) > CLEAR * L:               # not on another level than the body comes down on
                    lx = S.x + cl[i]["rest"][0]
                    ly = terrain(lx)
                lg.drop = clamp(lg.ball[1] - ly, 0, 0.1 * L)
                lg.ball = [lx, ly, lg.ball[2]]
                lg.swing = None
                lg.w = None
                lg.hd = S.h
                lg.ref_y = ly
                foot = cl[i].get("foot")
                lg.slope = _slope_at(terrain, lx, 0.5 * foot["fb"]) if foot else 0.0
                lg.join = lg.alpha + lg.slope
                wj = to_w(lg.ball)
                S.events.append({"type": "land", "leg": i, "x": wj[0], "y": ly, "z": wj[2], "hd": S.h, "side": cl[i]["side"]})
    if air:                                                 # the arms and the hips go on, to the place in the stride that it lands in
        dph = frac(J.phi - S.phase + 1)
        tlb = (J.vy + math.sqrt(J.vy * J.vy + 2 * G * max(0, J.y - (S.g_ref.x + ch["rootHeight"])))) / G
        S.phase = frac(S.phase + (dph - 1 if dph > 0.65 else dph) * min(dt / max(tlb, dt), 1) + 1)
    S.air_b += ((1 if air else 0) - S.air_b) * decay(24 / Tn0, dt)
    standing = vT <= 1e-4 and S.v < 0.05 * math.sqrt(G * L)
    if standing and not S.standing:
        # stopping: let any foot in the air finish its step on its own clock
        for lg in S.legs:
            sw0 = lg.swing
            if sw0 and not sw0.manual:
                tr = clamp((1 - sw0.s) * (1 - duty) * period, 0.06 * gp["Tn"], 0.2 * gp["Tn"])
                sw0.manual = True
                sw0.rate = max(1 - sw0.s, 0.05) / tr
                sw0.from_ = [lg.ball[0], lg.ball[1], lg.ball[2], lg.alpha]
    if not standing and S.standing:
        if not any(lg.swing for lg in S.legs):
            S.phase = frac(duty - phases[0] + 1)           # first leg is about to lift
    S.standing = standing
    if not standing and not air:
        S.phase = frac(S.phase + dt / period * (1 - clamp(1.6 * Tr.off * Tr.on, -0.35, 0.35)))      # (on stairs, sooner or later, until steps and treads agree)
    S.x += S.v * dx * dt
    kd = math.exp(-dt / (0.12 * Tn0))
    # drift: slow movement in any direction without turning to face it; the feet shuffle to keep up
    mv_in = inp.get("move") if standing else None
    mvx = (mv_in[0] or 0) if mv_in else 0
    mvz = (mv_in[1] or 0) if mv_in else 0
    mv_max = 0.33 * math.sqrt(G * L)
    mvm = math.sqrt(mvx * mvx + mvz * mvz)
    kmv = decay(20 / Tn0, dt)
    if mvm > mv_max:
        mvx *= mv_max / mvm
        mvz *= mv_max / mvm
    S.mv[0] += (mvx - S.mv[0]) * kmv
    S.mv[1] += (mvz - S.mv[1]) * kmv
    mvl = [S.mv[0] * hc + S.mv[1] * hs, -S.mv[0] * hs + S.mv[1] * hc]
    mvs = math.sqrt(mvl[0] * mvl[0] + mvl[1] * mvl[1])
    S.px += (hc * S.v * dx - hs * S.v * dz + S.kv[0] + S.mv[0] + hc * S.bl.v) * dt
    S.pz += (hs * S.v * dx + hc * S.v * dz + S.kv[1] + S.mv[1] + hs * S.bl.v) * dt
    S.kv[0] *= kd
    S.kv[1] *= kd
    # fighting stance: the feet stand staggered while on guard
    fight = ch.get("fight")
    S.stance.step(1 if standing and fight and S.guard.x > 0.5 else 0, 14, 1, dt)
    stK = clamp(S.stance.x, 0, 1) if fight else 0
    RC = weight.stand_to(S, ch, inp, st, dt, standing) if (st.get("weight") or 0) > 0 and ch.get("human") else None
    if RC is None:
        S.recoil = None
    stR = RC.w.x * (1 - stK) * L / 0.92 if RC else 0

    # (on the move a foot is not sent elsewhere all at once; on guard he goes slowly with the same foot ahead all the time)
    at, bK = S.bl.at, L / 0.92 * (1 if standing else 1 - smooth(0.4, 1.3, S.v))
    if ch.get("human"):
        for i in range(4):
            at[i] += (S.bl.f[i >> 1][i & 1] - at[i]) * (1 if standing else decay(7 / Tn0, dt))

    def rest_of(k):
        r0 = cl[k]["rest"]
        if stK > 0:
            so = fight["stance"][k]
            return [r0[0] + stK * so[0], r0[1] + stK * so[1]]
        if not human:
            return r0
        # (and where a guard or a blow puts them)
        r = [r0[0] + people.EASY * max(S.tall, 0) * (1 - gp["moving"]) + stR * (0.17 if k else -0.20), r0[1] + stR * (-1 if k else 1) * (0.04 + 0.05 * (RC.hip if RC else 0))]
        return [r[0] + at[2 * k] * bK, r[1] + at[2 * k + 1] * bK]

    # feet are remembered in the world: find where each one is in the body's frame this step
    for lg in S.legs:
        swp = lg.swing
        if swp and not swp.air:
            if swp.start_w is None:
                swp.start_w = list(lg.w) if lg.w else to_w(swp.start)
            swp.start = to_l(swp.start_w)
        elif not swp and lg.w:
            lg.ball = to_l(lg.w)
    S.idle_t = S.idle_t + dt if standing and not J and abs(S.om) < 0.2 else 0.0

    stance_travel = duty * gp["stride"]
    human = bool(ch.get("human"))
    hb, vn = S.habit, S.vary_now
    life = (st.get("life") or 0) if human else 0
    if human:
        for i in range(8):
            vn[i] += (life * W["own"] * S.vary[i] - vn[i]) * decay(8 / Tn0, dt)
        S.stride_k = (1 + 0.05 * hb[people.STRIDE]) * (1 + 0.045 * vn[0]) * W["stride"] * (1 - 0.16 * min(LQ, 1))
    # two legs on a side, one behind the other: once the steps are long enough for the hind foot to come forward past
    # where the fore foot goes back, the hind feet go down outside the fore feet, and the fore feet a little inside
    lane = [0.0] * n
    Rl = foot_clear(ch)
    if n >= 4 and not leg_room(ch):
        for i in range(n):
            for jl in range(n):
                if jl != i and cl[jl]["side"] == cl[i]["side"]:
                    gx = cl[i]["rest"][0] - cl[jl]["rest"][0]
                    wl2 = clamp((stance_travel + 3 * Rl - abs(gx)) / (2 * Rl), 0, 1)
                    lane[i] = (1 if cl[i]["side"] > 0 else -1) * wl2 * Rl * (1.2 if gx < 0 else -0.3) * dx * dx
    for i in range(n):
        lg = S.legs[i]
        ld = cl[i]
        foot = ld.get("foot")
        if air:
            # feet trail the body: legs stretch at take-off, tuck at the top, reach down to land
            psi_l = frac(J.phi + phases[i])
            offx = stance_travel * (0.5 - psi_l / duty) if psi_l < duty else -0.3 * stance_travel
            h_stand = ch["rootHeight"] + ld["attach"][1]
            lat = ld["rest"][1] - ld["attach"][2]
            lmx = 0.96 * (ld["upper"] + ld["lower"])
            ext = clamp((math.sqrt(max(lmx * lmx - lat * lat, 0)) + (foot["ah"] if foot else 0)) / h_stand, 1, 1.1)
            tuck = max(0, 0.3 * (1 - math.pow(J.vy / J.v0, 2)))
            if J.pounce:                                    # forelegs reach for the landing, hind legs trail
                if ch["beast"].get("mid") and J.vy < 0:
                    offx += 0.22 * L
                elif ld["attach"][0] > 0:
                    offx += (0.50 if J.vy < 0 else 0.30) * L
                else:
                    offx += -0.30 * L * max(0, J.vy / J.v0)
            txa = S.x + ld["rest"][0] + offx * dx
            if terrain(txa) - gl > CLEAR * L and terrain(txa) - (J.y - h_stand) > CLEAR * L:
                txa = S.x + ld["rest"][0]                   # a face ahead: the foot stays this side of it
            tya = max(J.y + ld["attach"][1] - h_stand * ext * (1 - tuck), terrain(txa) + 0.01 * L)
            # (they are where they land by the time they land)
            t_land = (J.vy + math.sqrt(J.vy * J.vy + 2 * G * max(0, J.y - (S.g_ref.x + ch["rootHeight"])))) / G
            kA = max(decay(34 / Tn0, dt), min(dt / max(t_land, dt), 1))
            lg.ball = [lerp(lg.ball[0] + S.v * dt, txa, kA), lerp(lg.ball[1], tya, kA), lerp(lg.ball[2], ld["rest"][1], kA)]
            lg.ball[1] = max(lg.ball[1], terrain(lg.ball[0]) + 0.004 * L)
            lg.alpha = lerp(lg.alpha, 0.12 + 0.6 * max(0, J.vy / J.v0), kA) if foot else 0.0
            lg.swing.tx = txa + S.v * t_land
            lg.swing.ty = terrain(lg.swing.tx)
            lg.ref_y = terrain(S.x + ld["rest"][0])
            lg.psi = psi_l
            lg.drop = 0.0
            continue
        psi = frac(S.phase + phases[i])
        lg.psi = psi
        lg.drop *= math.exp(-dt / 0.03)
        if not lg.swing and not standing and psi >= duty:
            lg.swing = Swing(list(lg.ball), _tilt(lg), psi0=min(psi, 0.97) - (dt / period if human else 0), ty=lg.ball[1],
                             roll0=lg.roll, on=lg.turn * (1 - duty) * period / gp["Tn"])
            if stairs > 0:
                people.feel(S, terrain, L, FALL)
        if human and standing and lg.swing and lg.swing.manual:      # sent somewhere else in the middle of a step: it takes another one from where the foot is
            if lg.swing.to is not None and abs(at[2 * i] - lg.swing.to) > 0.1 and lg.swing.s > 0.25:
                lg.w = None
                lg.swing = Swing(list(lg.ball), _tilt(lg), manual=True, rate=lg.swing.rate, tx=lg.ball[0], ty=lg.ball[1], tz=lg.ball[2])
            lg.swing.to = at[2 * i]
        sw = lg.swing
        if sw:
            done = False
            if sw.manual:
                sw.s += sw.rate * dt
                if sw.s >= 1:
                    sw.s = 1.0
                    done = True
            elif psi < duty and not sw.early:
                sw.s = 1.0
                done = True
            else:
                sw.s = max(sw.s, (psi - sw.psi0) / (1 - sw.psi0))
                if psi >= duty:
                    sw.early = False
            t_rem = 0.0 if done else (1 - sw.s) / sw.rate if sw.manual else (1 - psi) * period
            sw.t_rem = t_rem
            # land ahead of the hip so that mid-stance ends up under it; allow for speeding up or slowing down
            vL = clamp(S.v + S.a * t_rem, 0, ch["vmax"])
            lead = (0.5 * duty + (0.013 * (1 - gp["run"]) if human else 0)) * gp["stride"] * math.pow(clamp(vL / max(S.v, 0.05 * math.sqrt(G * L)), 0.4, 1.8), 0.6)
            if sw.manual:
                pl = frac(psi + t_rem / period)
                lead = 0 if standing or pl >= duty else S.v * period * (duty - pl - duty / 2)
            # where the foot's place under the body will be when it lands: the body will have moved on and turned
            fwd = S.v * t_rem + 0.5 * S.a * t_rem * t_rem * (0 if standing else 1)
            ang = S.om * t_rem
            ca, sa = math.cos(ang), math.sin(ang)
            rr = rest_of(i)
            rx = rr[0] + lead * dx
            rz = rr[1] + lead * dz + lane[i]
            own2 = 0 if human else (st.get("life") or 0) * people.loose_of(ch)
            if own2 > 0 and not standing:
                rx += 0.008 * L * own2 * S.beat.at[i][0]
                rz += 0.006 * L * own2 * S.beat.at[i][1]
            ch2, sh2 = math.cos(ang / 2), math.sin(ang / 2)
            if human:                                       # a person's feet come down nearer the middle line on the move; no two steps quite alike
                rz = lerp(rz, (1 if ld["side"] > 0 else -1) * max(lerp(0.66, 0.56, gp["run"]) * abs(rr[1]) * W["width"] + 0.012 * hb[people.WIDTH] + 0.017 * vn[1], 0.95 * ch["thick"]),
                          gp["moving"] * dx * dx * (1 - 0.7 * clamp(abs(S.om) / 1.5, 0, 1)))
            if dz:
                # going sideways, a foot closes up to the other but does not cross it, nor come nearer than the legs
                # are thick: the feet are set that much wider apart, as a side step is taken
                zmin = 0.5 * foot_clear(ch)
                sgz = 1 if ld["side"] > 0 else -1
                rz += sgz * max(0, zmin + abs(lead * dz) - abs(rr[1]))
                rz = max(rz, zmin) if sgz > 0 else min(rz, -zmin)
            if human and sw.manual:                         # he sets off in the middle of a step that was meant for standing: its place goes over to the new one, and does not leap there
                if sw.was and not standing and (sw.was[2] or abs(sw.was[0] - rx - (sw.shy[0] if sw.shy else 0)) > 0.06 * L):
                    sw.shy = [sw.was[0] - rx, sw.was[1] - rz]
                if sw.shy:
                    rx += sw.shy[0]
                    rz += sw.shy[1]
                    fade = math.exp(-6 / Tn0 * dt)
                    sw.shy = [sw.shy[0] * fade, sw.shy[1] * fade]
                sw.was = (rx, rz, standing)
            tx = S.x + fwd * (dx * ch2 - dz * sh2) + rx * ca - rz * sa
            tz = fwd * (dx * sh2 + dz * ch2) + rx * sa + rz * ca
            if standing and mvs > 1e-4:                     # drifting: step to where the body is going
                ahead = t_rem + 0.09 * gp["Tn"]
                tx += mvl[0] * ahead
                tz += mvl[1] * ahead
            if stairs > 0 and not standing and Tr.edges and foot:
                way = Tr.way or (-1 if terrain(tx, tz) < sw.start[1] - 0.05 * L else 1)
                # (chosen again when the body has slowed down meanwhile, and would not get there)
                if sw.tread is None or (way > 0 and sw.s < 0.5 and abs(sw.tread - tx) > 0.5 * L):
                    sw.tread = people.pick_tread(Tr, tx, foot, way, L, S.legs[1 - i].ball[0] if n == 2 and not S.legs[1 - i].swing else None)
                    Tr.off = clamp((sw.tread - tx) / gp["stride"], -0.5, 0.5)
                tx = lerp(tx, sw.tread, stairs * (1 - clamp(1.5 * abs(S.om), 0, 1)) * clamp(2.6 - abs(sw.tread - tx) / (0.3 * L), 0, 1))
            # not onto another foot, nor across it: a target inside another foot's clearance is drawn back toward this
            # leg's own place until it is outside
            if n > 1:
                Rc = foot_clear(ch)
                ox, oz = S.x + rr[0], rr[1]
                tx0, tz0 = tx, tz
                for j2 in range(n):
                    if j2 == i:
                        continue
                    lj = S.legs[j2]
                    if lj.swing:
                        if lj.swing.air or lj.swing.tz is None:
                            continue
                        qx, qz = lj.swing.tx, lj.swing.tz
                    else:
                        if not standing and frac(S.phase + phases[j2]) + t_rem / period >= duty + 0.35 * (1 - duty):
                            continue                        # (one that will have lifted, and be well on its way, is not in the way)
                        qx, qz = lj.ball[0], lj.ball[2]
                    ex, ez = tx - qx, tz - qz
                    e2 = ex * ex + ez * ez
                    if e2 >= Rc * Rc:
                        continue
                    ux2, uz2 = ox - tx, oz - tz
                    ul = math.sqrt(ux2 * ux2 + uz2 * uz2)
                    if ul < 1e-9:
                        ux2, uz2, ul = 0.0, (1.0 if ld["side"] > 0 else -1.0), 1.0
                    ux2 /= ul
                    uz2 /= ul
                    eb = ex * ux2 + ez * uz2
                    sq = min(-eb + math.sqrt(max(eb * eb - (e2 - Rc * Rc), 0)), ul)
                    tx += sq * ux2
                    tz += sq * uz2
                # when the way is free again it is let go by degrees, and not at all when this foot is about to land
                hx, hz = tx - tx0, tz - tz0
                if sw.tread is None and hx * hx + hz * hz < sw.hold[0] * sw.hold[0] + sw.hold[1] * sw.hold[1]:
                    keep = lerp(math.exp(-20 / Tn0 * dt), 1, smooth(0.35, 0.75, sw.s))
                    hx, hz = lerp(hx, sw.hold[0], keep), lerp(hz, sw.hold[1], keep)
                    tx, tz = tx0 + hx, tz0 + hz
                sw.hold = (hx, hz)
            ty = terrain(tx, tz)
            over = bool(ch.get("jumpH")) and ty < S.g_ref.x - fall
            if ch.get("jumpH") and ty > S.g_ref.x + fall and not (sw.tread is not None and ty - sw.start[1] < fall):
                # nor onto what is too high to step up onto in one: the foot comes down this side of the rise, as far on as it can
                ux, lo, hi = S.x + rr[0], 0.0, 1.0
                for _ in range(8):
                    um = 0.5 * (lo + hi)
                    if terrain(lerp(ux, tx, um), lerp(rr[1], tz, um)) > S.g_ref.x + fall:
                        hi = um
                    else:
                        lo = um
                um = math.sqrt((tx - ux) * (tx - ux) + (tz - rr[1]) * (tz - rr[1]))
                if foot and stairs > 0 and um > 1e-6:
                    lo = max(0, lo - foot["toe"] / um)      # (with its toes this side of it too)
                tx, tz = lerp(ux, tx, lo), lerp(rr[1], tz, lo)
                ty = terrain(tx, tz)
            if over:
                ty = S.g_ref.x                              # nothing there to step on: the foot goes out over the drop
            sw.tx, sw.ty, sw.tz = tx, ty, tz
            on0 = (foot["toe"] - math.sqrt(foot["toe"] * foot["toe"] - sw.roll0 * sw.roll0)) * dx if sw.roll0 else 0
            e = people.swing_on(sw.s, gp["run"]) if human and not sw.manual else ease(sw.s, st["snap"])
            bx = lerp(sw.start[0] + on0, tx, e)
            bz = lerp(sw.start[2], tz, e)
            # on its way the foot keeps as far out to its side as where it left the ground or where it is going, and
            # goes round a planted foot of the other side, on its own side of it
            if sw.z0 is None:
                sw.z0 = sw.start[2]
            if n > 1 and not sw.air:
                sgq = 1 if ld["side"] > 0 else -1
                zf = sgq * min(sgq * sw.z0, sgq * tz)
                if sgq * (zf - bz) > 0:
                    bz = zf
            if n > 1:
                Rp = foot_clear(ch)
                sgp = 1 if ld["side"] > 0 else -1
                Rp += min(0.4 * abs(S.om) * S.v / G * ch["rootHeight"], 0.6 * Rp)      # leaning into a turn brings the knees over: more room
                for jp in range(n):
                    if jp == i or S.legs[jp].swing or cl[jp]["side"] == ld["side"]:
                        continue
                    px2 = bx - S.legs[jp].ball[0]
                    zl = S.legs[jp].ball[2] + sgp * (Rp - 0.5 * px2 * px2 / Rp)
                    bz += sgp * heel_down(sgp * (zl - bz), 0.02 * L)      # (in a bow, not in a zigzag)
            dist = math.sqrt(math.pow(tx - sw.start[0], 2) + math.pow(tz - sw.start[2], 2))
            lift = L * lerp(ch["liftWalk"], ch["liftRun"], S.run) * st["step"] * clamp(dist / (0.3 * L), 0.2, 1) * (0.7 if sw.manual else 1) * (1 + 0.12 * own2 * S.beat.high[i])
            up = ty > sw.start[1]
            ey = 1 - math.pow(1 - sw.s, 3) if up else math.pow(sw.s, 3)   # rise early onto a ledge, drop late off one
            if stairs > 0:                                  # (a person sets the foot down, and does not stamp)
                ey = lerp(ey, smooth(0, 0.68, sw.s) if up else smooth(0.28, 1, sw.s), stairs)
            eY = lerp(e, ey, clamp(abs(ty - sw.start[1]) / (0.1 * L), 0, 1))
            own = clamp(dist / (0.3 * L), 0.2, 1) * st["step"] * (1 + 0.12 * vn[6]) if human and not sw.manual else 0      # a person's step
            by = lerp(sw.start[1], ty, eY) + (own * L * people.swing_up(sw.s, S.run, gp["Fr"]) + sw.roll0 * (1 - smooth(0, 0.45, sw.s)) if own else lift * math.sin(math.pi * sw.s))
            if stairs > 0 and Tr.edges and foot and abs(S.om) < 0.6:
                clr = people.over_edges(Tr, bx, foot, L)
                if clr > by:
                    by = lerp(by, clr, stairs * smooth(0, 0.12, sw.s) * (1 - smooth(0.92, 1, sw.s)))
            by = max(by, terrain(bx, bz) + 0.004 * L)
            # a step that has changed its mind (the body stops): it goes on from where the foot is, and what that differs from the new way wears off on the way down
            if sw.from_:
                sw.off = [sw.from_[0] - bx, sw.from_[1] - by, sw.from_[2] - bz, min(sw.s, 0.95)]
            if sw.off:
                ko = 1 - smooth(sw.off[3], 1, sw.s)
                bx += sw.off[0] * ko
                by = max(by + sw.off[1] * ko, terrain(bx, bz) + 0.004 * L)
                bz += sw.off[2] * ko
            if foot:
                land_a = -foot["strike"] * (1 - 0.8 * S.run) * clamp(dist / (0.3 * L), 0, 1) * (0.3 if sw.manual else 1)
                if stairs > 0 and not over:                 # down a step the front of the foot lands first
                    land_a = lerp(land_a, 0.38, clamp((sw.start[1] - ty) / (0.13 * L), 0, 1) * stairs * (0.5 if sw.manual else 1))
                if own:
                    lg.alpha = people.swing_foot(sw.s, S.run, gp["Fr"], sw.alpha0, sw.on, land_a, own)
                else:
                    lg.alpha = sw.alpha0 * (1 - smooth(0, 0.55, sw.s)) + land_a * smooth(0.5, 0.95, sw.s)
                if stairs > 0 and up and lg.alpha > 0.15:   # up a step the toes are held up
                    lg.alpha = lerp(lg.alpha, 0.15, 0.8 * stairs * clamp((ty - sw.start[1]) / (0.13 * L), 0, 1) * smooth(0, 0.22, sw.s))
                if sw.from_:
                    sw.off_a = sw.from_[3] - lg.alpha
                if sw.off:
                    lg.alpha += sw.off_a * (1 - smooth(sw.off[3], 1, sw.s))
            sw.from_ = None
            if done and over:
                done = False
                sw.s = 1.0
            if done:
                gy = terrain(bx, bz)
                lg.drop = by - gy
                lg.ball = [bx, gy, bz]
                lg.swing = None
                lg.w = None
                lg.hd = S.h
                lg.slope = _slope_at(terrain, bx, 0.5 * foot["fb"]) if foot else 0.0
                lg.join = lg.alpha + lg.slope
                lg.ref_y = gy
                if life > 0:
                    people.new_step(S)
                if (st.get("life") or 0) > 0:
                    people.new_beat(S, i)
                if stairs > 0 and sw.start[1] - gy > 0.05 * L and not sw.manual:      # and is caught
                    fell = math.sqrt(2 * G * min(sw.start[1] - gy, 0.4 * L)) * stairs
                    S.lean.v += 0.20 * fell
                    S.rise.v += 0.6 * fell
                wl = to_w(lg.ball)
                S.events.append({"type": "land", "leg": i, "x": wl[0], "y": gy, "z": wl[2], "hd": S.h, "side": ld["side"]})
            else:
                lg.ball = [bx, by, bz]
                lg.ref_y = ty
                if stairs > 0 and not over:                 # (down a step the weight stays on the leg behind, and comes down late)
                    q = smooth(0.10 - 0.2 * gp["run"], 0.95 - 0.3 * gp["run"], sw.s) if ty < sw.start[1] else smooth(-0.10, 0.60, sw.s)
                    lg.ref_y = lerp(ty, lerp(sw.start[1], ty, q), stairs)
        else:
            lg.ref_y = lg.ball[1]
    if not standing:
        S.lag = 0.0
    if standing and not any(lg.swing for lg in S.legs):
        # standing still (or turning on the spot): bring the worst-placed foot back under the body (of feet equally
        # badly placed, as mirrored ones are, the first: a later one has to be worse by more than a billionth of a leg)
        worst, worst_d, offs = -1, 0.09 * L, []
        for i in range(n):
            bl = S.legs[i].ball
            rs = rest_of(i)
            off = math.sqrt(math.pow(bl[0] - (S.x + rs[0]), 2) + math.pow(bl[2] - rs[1], 2)) + 0.2 * L * abs(wrap_pi(S.h - S.legs[i].hd))
            if S.bl.one and S.bl.one != i + 1:               # (in a blow it is one foot's turn, and the other one waits)
                off = 0
            offs.append(off)
            if off > worst_d + (0 if worst < 0 else 1e-9 * L):
                worst_d = off
                worst = i
        S.lag = max(offs) / L
        if worst >= 0:
            grp = (ch["gait"].get("run") or ch["gait"]["walk"])["phases"]
            for i in range(n):
                # legs that move together in the gait step together here too (the spider's tripods)
                if i != worst and (offs[i] < 0.045 * L or abs(wrap_pi(TAU * (grp[i] - grp[worst]))) > 0.1):
                    continue
                lg = S.legs[i]
                lg.swing = Swing(list(lg.ball), _tilt(lg), manual=True, rate=S.bl.fast / ((0.17 - 0.05 * clamp(mvs / (0.5 * mv_max), 0, 1)) * gp["Tn"]),
                                 tx=lg.ball[0], ty=lg.ball[1], tz=lg.ball[2])

    # body height follows the feet, softened by a spring
    mean_y = mx = 0.0
    for i in range(n):
        mean_y += S.legs[i].ref_y
        mx += cl[i]["rest"][0]
    mean_y /= n
    mx /= n
    S.g_ref.step(mean_y, 27 / Tn0, 1, dt)
    sxx = sxy = 0.0
    for i in range(n):
        rx = cl[i]["rest"][0] - mx
        sxx += rx * rx
        sxy += rx * (S.legs[i].ref_y - mean_y)
    pitch_t = clamp(math.atan(sxy / sxx), -0.4, 0.4) if sxx > 1e-6 else 0.0
    if air and J.pounce:
        pitch_t = clamp(0.8 * math.atan2(J.vy, max(S.v, 0.5)), -0.45, 0.45)      # nose follows the arc
    S.pitch.step(pitch_t, 20 / Tn0, 1, dt)
    pitch, flex = S.pitch.x, 0.0
    beast = ch.get("beast")
    if beast and gp["gal"] > 1e-3:
        # gallop: the back stretches out as the hind legs drive and bunches up in the air
        flex = -beast["flex"] * gp["gal"] * math.cos(TAU * (S.phase - 0.42))
        pitch += beast["rock"] * gp["gal"] * math.cos(TAU * (S.phase - 0.10))
    cp, sn = math.cos(pitch), math.sin(pitch)

    if human:
        busy = J or S.act or S.carry or S.stun > 0 or inp.get("guard") or S.guard.x > 0.05
        hip_y, hip_a = people.hips_at(ch, gp["stride"])
        up_there = (cl[0]["foot"]["ah"] + 0.97 * (cl[0]["upper"] + cl[0]["lower"]) - cl[0]["attach"][1] - ch["rootHeight"]
                    - 0.5 * Tr.rise * Tr.many - (0.11 * Tn0 * Tr.rise * Tr.many / period if Tr.way < 0 else 0))
        S.tall += ((0 if busy else lerp(lerp(ch["tall"], hip_y - ch["rootHeight"], gp["moving"] * (1 - gp["run"])), up_there, Tr.on * stairs) * (1 - S.crouch) * (1 - 0.4 * gp["run"]) * (1 - S.wade) * dx * dx) - S.tall) * decay(12 / Tn0, dt)
    h = ch["rootHeight"] * (1 - ch["crouchDrop"] * S.crouch) * (1 - ch["runDrop"] * gp["run"]) + S.tall - 0.035 * L * min(LQ, 1)
    phi_mid = duty / 2 - phases[0]

    def rise(ph):
        c0 = math.cos(2 * TAU * (ph - phi_mid))
        return (-1 if c0 < 0 else 1) * math.pow(abs(c0), 1 - 0.6 * st["snap"])
    bob_w = lerp(gp["Aw"], hip_a, dx * dx * (1 - S.crouch)) if human else gp["Aw"]
    bob_a = st["bounce"] * (1 + 0.15 * hb[people.BOUNCE]) * W["bounce"] * (1 - 0.3 * min(LQ, 1)) * ch["bob"] * gp["moving"] * ((1 - gp["run"]) * bob_w - gp["run"] * gp["Ar"]) * (1 - 0.6 * S.wade) * (1 - 0.85 * Tr.on * stairs)
    bob = bob_a * rise(S.phase)
    bob_l = (bob_a * rise(-phases[0]) - bob) * (1 - gp["run"]) if human else 0      # how much lower a walker's hips will be when a foot comes down
    if gp["gal"] > 1e-3:                                   # one rise and fall a stride, highest in flight
        bob = lerp(bob, st["bounce"] * ch["bob"] * 0.075 * L * math.cos(TAU * (S.phase - 0.95)), gp["gal"])
    sway = 0.02 * L * ch["sway"] * W["sway"] * (1 - gp["run"]) * gp["moving"] * math.cos(TAU * (S.phase - phi_mid)) * cl[0]["side"]
    # idle: slow weight shifts; the planted feet stay put, so the knees and hips do the work
    idle = (1 - gp["moving"]) * (0 if J else 1) * (1 - (st.get("still") or 0))      # still: no life in a standing body
    P = idle_period(L)
    ix = 0.012 * L * idle * idle_noise(S.t, P, 1.0) - (S.act_back or 0) + (RC.b.x if RC else 0)
    iy = -0.008 * L * idle * (1 + idle_noise(S.t, P, 3.0))
    if S.act_rise and cl[0].get("foot"):                   # up on the toes
        iy += S.act_rise * cl[0]["foot"]["fb"] * math.sin(TIPTOE)
    sway += 0.03 * L * idle * idle_noise(S.t, P, 2.0) + (S.bl.side * L / 0.92 if human else 0)
    # a person who stands about rests on one leg, then on the other
    if life > 0 and standing and not J and not S.act:
        W0 = S.rest
        W0.t += dt
        if W0.t >= W0.wait:
            ra, rb = people.rnd(S), people.rnd(S)
            W0.side = 0 if ra < 0.2 else -1 if W0.side > 0 else 1 if W0.side < 0 else 1 if ra < 0.6 else -1
            W0.wait = 4 + 9 * rb
            W0.t = 0.0
    if human:
        S.rest.x.step(life * S.rest.side if standing and not J and not S.act and not S.carry and S.guard.x < 0.05 and dx > 0 else 0, 3.2 if standing else 12, 1, dt)
        sway += 0.052 * L * S.rest.x.x + (RC.s.x if RC else 0)
    # lean into a turn, from the feet up, by the angle that balances the sideways pull
    S.bank.step(clamp(math.atan(S.v * S.om / G) * st["lean"], -0.4, 0.4), 30 / Tn0, 1, dt)
    S.side.step(0, 26 / Tn0, 0.7, dt)
    bank_t = math.tan(S.bank.x)
    sway0 = sway + S.side.x
    sway = sway0 + bank_t * h
    if J and J.stage == "prep":
        S.hop.step(-0.22 * h, 30 / Tn0, 1, dt)
    elif J and J.stage == "push":
        S.hop.v += J.acc * dt
        S.hop.x += S.hop.v * dt
    elif not air:
        # (the step in which it lands has already been moved through the air: the spring takes over from the next)
        if J and J.landed:
            J.landed = False
            S.hop.x = J.y - (S.g_ref.x + h + bob)
            S.hop.v = J.vy
        else:
            S.hop.step(-0.30 * h * S.brace_h if S.stun > 0 else 0, 21 / Tn0, 0.75, dt)
        if J and J.stage == "land" and J.t > 0.3 * Tn0 and abs(S.hop.x) < 0.01 * L:
            S.jump = None
    else:
        S.hop.x = 0.0
        S.hop.v = 0.0
    S.hop.x = max(S.hop.x, -0.45 * h)
    y0 = J.y if air else S.g_ref.x + h + bob + iy + S.hop.x

    # a person's hips turn with the legs (hy: right side forward) and tip down on the side of the leg in the air (hr: right side up)
    hy = hr = 0.0
    if human:
        ps_r = frac(S.phase + phases[0])
        hk = gp["moving"] * (1 + 0.2 * hb[people.HIPS]) * (1 - 0.5 * S.wade)
        hy = lerp(0.080, 0.125, gp["run"]) * W["turn"] * (1 - 0.35 * min(LQ, 1)) * hk * dx * math.cos(TAU * (ps_r - lerp(1, 0.6, gp["run"])))
        hr = lerp(0.055, 0.080, gp["run"]) * W["hips"] * ch["sway"] * hk * math.cos(TAU * (ps_r - lerp(0.22, 0.13, gp["run"]))) + 0.055 * S.rest.x.x
        if RC:
            hy -= 0.22 * RC.w.x                             # (the hips turned to the foot that is behind)
        hy += S.bl.hy
    hips, ankles, foot_yaw, need = [], [], [], 0.0
    for i in range(n):
        lg = S.legs[i]
        ld = cl[i]
        at = ld["attach"]
        cpl, snl = cp, sn
        if flex:                                            # each end of a bending spine carries its own legs
            fa = pitch + (flex if at[0] < 0 else -flex)
            cpl, snl = math.cos(fa), math.sin(fa)
        hip = [S.x + ix + at[0] * cpl - at[1] * snl, y0 + at[0] * snl + at[1] * cpl, at[2] + sway]
        if human:
            hip[0] += at[2] * math.sin(hy)
            hip[1] += at[2] * math.sin(hr)
            hip[2] -= at[2] * (1 - math.cos(hy) * math.cos(hr))
        ball = [lg.ball[0], lg.ball[1] + lg.drop, lg.ball[2]]
        ankle, heel, toe, fy = ball, None, None, 0.0
        F = ld.get("foot")
        if F:
            if not lg.swing:
                behind, was = (hip[0] - ball[0]) / L, lg.alpha
                if human:
                    most = max(lerp(0.42, (0.5 * duty - 0.013) * gp["stride"] / L, 0.8), 0.2)
                    hl = lerp(people.heel_up(behind, most, gp["moving"]), F["heelLift"] * (smooth(0.06, 0.46, behind) + 0.25 * smooth(0.44, 0.60, behind)), gp["run"])
                else:
                    hl = F["heelLift"] * smooth(0.2, 0.62, behind)
                heel_a = hl * (0.4 + 0.6 * gp["moving"])
                # it lands as it was held in the air, and from there is let down on to the ground: not with a jolt, and quickly
                if lg.join is not None:
                    lg.strike = Spring(lg.join - heel_a)
                    lg.join = None
                else:
                    lg.strike.settle(2 / ((0.026 if human else 0.035) * gp["Tn"]), dt)
                lg.alpha = lg.strike.x + heel_a
                if human:                                   # how fast it tips, for the swing to go on with, and how far it is over its toes
                    lg.turn = clamp((lg.alpha - was) / dt * gp["Tn"], 0, 15)
                    lg.roll = F["toe"] * people.toe_roll(behind, most) * gp["moving"] * (1 - gp["run"])
            # (up on his toes for something, and not twice as far where the heel is up already)
            lg.up = 0.0 if lg.swing else TIPTOE * S.act_rise + (max(0, S.bl.heel[i] - 0.7 * max(lg.alpha, 0)) if human and i < 2 else 0)
            al = lg.alpha + lg.up
            rot = al - (0 if lg.swing else lg.slope)
            ca, sa = math.cos(rot), math.sin(rot)
            up2 = 0 if lg.swing else lg.roll
            b2 = [ball[0] + (F["toe"] - math.sqrt(F["toe"] * F["toe"] - up2 * up2) if up2 else 0), ball[1] + (F["fb"] + F["hb"]) * math.sin(heel_down(-al, 0.25 * smooth(0, 0.2, lg.swing.s) * (1 - smooth(0.85, 1, lg.swing.s)) if lg.swing and not lg.swing.air else 0)) + up2, ball[2]]   # toes up: pivot on the heel
            ankle = [b2[0] - F["fb"] * ca + F["ah"] * sa, b2[1] + F["fb"] * sa + F["ah"] * ca, b2[2]]
            heel = [b2[0] - (F["fb"] + F["hb"]) * ca, b2[1] + (F["fb"] + F["hb"]) * sa, b2[2]]
            # the toes: flat on the ground while the heel comes up; in the air, in line with the foot
            ta = (lerp(math.asin(clamp((lg.swing.roll0 or 0) / F["toe"], 0, 1)), rot, smooth(0, 0.25, lg.swing.s)) if human and lg.swing and not lg.swing.air else 0) if rot > 0 else rot
            toe = [ball[0] + F["toe"], ball[1], ball[2]] if up2 else [b2[0] + F["toe"], b2[1], b2[2]] if ta == 0 else [b2[0] + F["toe"] * math.cos(ta), b2[1] - F["toe"] * math.sin(ta), b2[2]]
            ball = b2
            if human:
                # the foot keeps the way it was put down while the body turns over it (turning on the spot it pivots half-way),
                # and swings round to the body's new way in the air; people's toes point a little out
                fy = clamp(wrap_pi(lg.hd - S.h), -0.9, 0.9) * lerp(0.5, 1, gp["moving"]) * (
                    (1 - S.air_b if lg.swing.air else 1 - smooth(0, 0.7, lg.swing.s)) if lg.swing else 1)
                fy += (1 if ld["side"] > 0 else -1) * (S.bl.out[i].x if i < 2 else 0)
                fo = fy + (1 if ld["side"] > 0 else -1) * lerp(0.12, 0.04, gp["run"]) * W["toes"] * abs(dx)
                cf, sf = math.cos(fo), math.sin(fo)
                ankle, heel, toe = ([b2[0] + (q[0] - b2[0]) * cf, q[1], b2[2] + (q[0] - b2[0]) * sf] for q in (ankle, heel, toe))
        foot_yaw.append(fy)
        hips.append(hip)
        ankles.append((ankle, heel, toe, ball))
        if not lg.swing:
            l_max = (lerp(0.9965, 0.9925, gp["run"]) if human else 0.985) * (ld["upper"] + ld["lower"])
            dh2 = math.pow(ankle[0] - hip[0], 2) + math.pow(ankle[2] - hip[2], 2)
            top = ankle[1] + math.sqrt(max(l_max * l_max - dh2, 0))
            lg.over = hip[1] - top
            lg.behind = hip[0] - ankle[0]
            need = max(need, heel_down(lg.over, 0.006 * L) if human else lg.over)      # (the last of the reach is given up by degrees, or the knee would lock with a snap)
            # a planted foot that the body has been carried across in a side step has run out of room as surely as one out of reach
            if dz and (1 if ld["side"] > 0 else -1) * lg.ball[2] < 0.25 * foot_clear(ch):
                lg.over = max(lg.over, 0.04 * L)
                lg.behind = max(lg.behind, 1e-3)
        else:
            lg.over = 0.0
            # a foot on its way down: what its leg will want when it lands is let in as the landing nears
            sw3 = lg.swing
            ws = 0.0 if sw3.air or sw3.tx is None or sw3.tz is None else smooth(0.45, 1, sw3.s)
            if ws > 0:
                lm2 = (lerp(0.9965, 0.9925, gp["run"]) if human else 0.985) * (ld["upper"] + ld["lower"])
                hx3 = hip[0] + S.v * dx * sw3.t_rem
                px3 = ankle[0] + sw3.tx - lg.ball[0]
                py3 = ankle[1] + sw3.ty - lg.ball[1]
                pz3 = ankle[2] + sw3.tz - lg.ball[2]
                d3 = math.pow(px3 - hx3, 2) + math.pow(pz3 - hip[2], 2)
                need = max(need, ws * (hip[1] + bob_l - (py3 + math.sqrt(max(lm2 * lm2 - d3, 0)))))
        raw = clamp((lg.ball[0] - hip[0]) / (0.5 * stance_travel + 0.08 * L), -1, 1)
        lg.fwd += (raw - lg.fwd) * decay(40 / Tn0, dt)
    # a trailing foot that has run out of reach steps early, as long as enough other feet are down
    if not standing:
        down = sum(1 for lg in S.legs if not lg.swing)
        for lg in S.legs:
            if not lg.swing and lg.over > (0.015 + 0.10 * Tr.on * stairs if human else 0.03) * L and lg.behind > 0 and down - 1 >= max(1, (n >> 1) - 1) and lg.psi < duty - 0.02:
                if lg.psi > duty - 0.2:
                    # close to its normal lift-off: simply start the real step a little early
                    if stairs > 0:
                        people.feel(S, terrain, L, FALL)
                    lg.swing = Swing(list(lg.ball), _tilt(lg), psi0=lg.psi, early=True, tx=lg.ball[0], ty=lg.ball[1], tz=lg.ball[2],
                                     roll0=lg.roll, on=lg.turn * (1 - duty) * period / gp["Tn"])
                else:
                    # far out of step (a gait change): one quick corrective step
                    lg.swing = Swing(list(lg.ball), _tilt(lg), manual=True, rate=1 / max(0.7 * (1 - duty) * period, 0.08 * gp["Tn"]),
                                     tx=lg.ball[0], ty=lg.ball[1], tz=lg.ball[2])
                down -= 1
    # if a planted leg still cannot reach, the body sinks instead of the foot sliding
    need = min(need, 0.4 * h)
    # (just down from the air the hips are coming down anyway: the reach is taken up gently)
    rise_k = 10 if J and J.stage == "land" and J.t < 0.06 * Tn0 else 50
    S.reach_drop += (need - S.reach_drop) * (decay(rise_k, dt) if need > S.reach_drop else decay(1 / (0.08 * gp["Tn"]), dt))
    S.y = y0 - S.reach_drop

    def world(p):                                           # a point of the body's frame, in the world
        x, z = p[0] - S.x, p[2]
        return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]

    legs = []
    for i in range(n):
        lg = S.legs[i]
        ld = cl[i]
        hips[i][1] -= S.reach_drop
        ankle, heel, toe, ball = ankles[i]
        if human:                                           # a leg comes gently to its full length, and not with a snap
            d0 = [hips[i][k] - ankle[k] for k in range(3)]
            r0 = math.sqrt(d0[0] * d0[0] + d0[1] * d0[1] + d0[2] * d0[2]) / (ld["upper"] + ld["lower"])
            # (in the air its knee stays a little bent; on the ground, as it leaves it and as it comes back to it, hardly)
            fs0 = max(smooth(0.80, 1, lg.swing.s), 1 - smooth(0, 0.30, lg.swing.s)) if lg.swing and not lg.swing.air else 1
            r1, room1 = lerp(0.980, 0.9925, fs0), lerp(0.016, 0.004, fs0)
            if r0 > r1:
                # (with the foot on the ground it is the heel that gives, not the hold of the ball)
                full = ld["upper"] + ld["lower"]
                ex0 = r0 - r1 - room1 * (1 - math.exp((r1 - r0) / room1))
                if heel:
                    ankle, heel = _heel_give(ankle, heel, ball, hips[i], full * (r0 - fs0 * ex0))
                d0 = [hips[i][k] - ankle[k] for k in range(3)]
                l1 = math.sqrt(d0[0] * d0[0] + d0[1] * d0[1] + d0[2] * d0[2])
                k0 = max(0, l1 - full * (r0 - ex0)) / l1
                ankle, heel, toe, ball = ([q[k] + d0[k] * k0 for k in range(3)] if q else q for q in (ankle, heel, toe, ball))
        knee, end = ik2(hips[i], ankle, ld["upper"], ld["lower"], [1, 0, (0.14 if ld["side"] > 0 else -0.14) * gp["moving"] + 0.5 * foot_yaw[i]] if human else ld["pole"])      # (a person's knees point a little out, and half-way to where the foot points)
        sw = lg.swing
        target = [sw.tx, sw.ty, ld["rest"][1] if sw.tz is None else sw.tz] if sw else None
        legs.append({"hip": hips[i], "knee": knee, "ankle": end, "heel": heel, "toe": toe, "ball": ball, "planted": not sw, "target": target,
                     "side": ld["side"]})

    # backpack / tail: a loose spring dragged along by the body's vertical motion
    vy = (S.y - S.last_y) / dt
    S.last_y = S.y
    S.pack.v -= (vy - (S.pack_vy or 0)) * 0.6
    S.pack_vy = vy
    S.pack.step(0, 60 / Tn0, 0.35, dt)

    if air:
        gait = "Jump"
    elif standing or S.v < 0.02:
        gait = "Standing"
    elif gp["gal"] > 0.5:
        gait = "Gallop"
    elif gp["run"] > 0.5:
        gait = "Trot" if ch["kind"] == "quad" and n > 2 else "Run"
    else:
        gait = "Walk"
    S.stats = {"Fr": gp["Fr"], "stride": gp["stride"], "period": period, "duty": duty, "run": gp["run"], "phases": phases, "v": S.v,
               "gait": gait, "idlePeriod": P, "steps": 60 * n / period if S.v > 0.02 else 0, "air": max(0, 1 - 2 * duty) if ch["gait"].get("run") else 0,
               "heading": S.h, "turn": S.om}
    if upper is not None:
        aim = inp.get("aim")
        acc_lean = math.atan(S.a / G) * 0.55 * st["lean"]
        B = {"root": [S.x + ix, S.y, sway], "pitch": pitch, "gp": gp, "Tn": Tn0, "idle": idle, "P": P, "bank": bank_t, "sway0": sway0,
             "aim": to_l([aim[0], aim[1], aim[2] if len(aim) > 2 else S.pz]) if aim and not S.carry else None,
             "to_l": to_l, "to_w": to_w, "terrain": terrain, "ground": terrain_w, "flex": flex,
             "human": {"dx": dx, "psi": frac(S.phase + phases[0])} if human else None, "om": S.om,
             "drift": [mvl[0] + S.kv[0] * hc + S.kv[1] * hs, mvl[1] - S.kv[0] * hs + S.kv[1] * hc],
             "prep": clamp(-S.hop.x / (0.22 * h), 0, 1) if J and J.stage in ("prep", "push") else 0,
             "leanBase": ((0.03 + 0.05 * min(gp["Fr"], 2) + 0.09 * gp["run"]) * st["lean"] * dx + acc_lean * dx + 0.42 * S.crouch) - 0.8 * S.hop.x / h - 0.06 * S.air_b + (0.03 * hb[people.LEAN] + 0.015 * vn[7] - 0.045 * gp["run"] * dx + W["lean"] * (1 - 0.5 * gp["run"]) + (LD.lean if LD else 0) + ((0.02 if RC.hip else 0.08) * RC.q.x if RC else 0) if human else 0)}
        S.local = upper(S, ch, inp, st, dt, legs, B)
        S.local["heading"] = S.h
        if human:
            S.had = S.local                                 # (where what he carries was, for its weight at the next step)
    for lg in S.legs:
        if not lg.swing and not lg.w:
            lg.w = to_w(lg.ball)
    if upper is not None:
        S.stats["ammo"] = list(S.ammo) if S.ammo else None
        S.stats["kit"] = S.kit
        S.stats["action"] = S.act["name"] if S.act else None
        S.pose = pose_to_world(S.local, (S.x, S.px, S.pz, hc, hs))
        return S.pose
    for l in legs:
        for key in ("hip", "knee", "ankle", "heel", "toe", "ball", "target"):
            if l[key] is not None:
                l[key] = world(l[key])
    # The one thing the action layer (stage 3) feeds back into the ground step when nothing is being done:
    # a mantis rocks like a leaf in the wind while it stands.
    arthro = ch.get("arthro")
    if arthro:
        S.act_back = arthro["rock"] * math.sin(TAU * S.t / 1.4) if arthro.get("rock") and standing else 0.0
    S.pose = {"kind": ch["kind"], "heading": S.h, "root": world([S.x + ix, S.y, sway]), "pitch": pitch, "legs": legs, "crouch": S.crouch}
    return S.pose
