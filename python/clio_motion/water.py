# Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
"""In the water: a body that swims, and fish.  A port of the JavaScript reference (js/core.js).

A body with ``swim`` in its character floats off its feet where the water is deep enough (the ground step hands
it over, see ground.py) and is stepped here until the bottom comes up under it again.  A fish is always here.
The water's surface is ``S.water``: a function of the place in the world that gives its height, or None.
"""
import math

from .kernel import G, TAU, Spring, clamp, decay, frac, ik2, lerp, smooth, wrap_pi
from .ground import float_depth, pose_to_world, step_ground, water_at


def _add(a, b):
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]


def _sub(a, b):
    return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]


def _mul(a, s):
    return [a[0] * s, a[1] * s, a[2] * s]


def _len(a):
    return math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])


def _lerp3(a, b, t):
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]


def given(x):
    """Whether an input was given at all: an empty table counts (the reference's {} is a yes)."""
    return x is not None and x is not False and x != 0


def to_swim(S, ch, terrain_w, vy, y):
    """Off its feet and into the water, with the speed it has (vy: how fast it is going down or up; y: where its hips are)."""
    from .modes import let_go
    v = S.v
    wy = water_at(S, S.px, S.pz)
    let_go(S)
    S.act = None
    S.mode = "swim"
    S.swim = {"vy": vy or 0.0, "pit": Spring(0.10), "k": 0.0, "t": 0.0, "sub": 0.0, "work": 0.0}
    S.jump = None
    S.hop.x = S.hop.v = 0.0
    S.reach_drop = 0.0
    S.air_b = 0.0
    S.y = S.last_y = y
    S.v = v
    S.standing = False
    S.vl = None
    S.stun = 0.0
    S.wade = 1.0
    if vy < -1:
        S.events.append({"type": "splash", "pos": [S.px, wy, S.pz], "v": -vy, "depth": wy - terrain_w(S.px, S.pz)})


def step_swim_body(S, ch, inp, st, terrain_w, dt):
    """A person in deep water: treading upright when still, a crawl along the surface when moving, under it with
    ``dive`` (metres under the surface).  Inputs: speed, steer or heading, dive."""
    from . import body as _b
    from .modes import leave_ladder
    W, T, A, Q = S.swim, ch["torso"], ch["arms"], ch["swim"]
    k = ch["L"] / 0.92
    S.t += dt
    W["t"] += dt
    heading = inp.get("heading")
    he = wrap_pi(heading - S.h) if heading is not None else 0.0
    om_t = clamp(he * 2.5, -1.3, 1.3) if heading is not None else clamp(inp.get("steer") or 0, -1, 1) * 1.3
    S.om += (om_t - S.om) * decay(4, dt)
    S.h = wrap_pi(S.h + S.om * dt)
    hc, hs = math.cos(S.h), math.sin(S.h)

    def terrain(lx, lz=0.0):
        return terrain_w(S.px + (lx - S.x) * hc - lz * hs, S.pz + (lx - S.x) * hs + lz * hc)

    wy = water_at(S, S.px, S.pz)
    floor = terrain(S.x, 0)
    deep = wy - floor
    d_out = float_depth(ch) - 0.22 * T["len"]
    # the bottom has come up (or the water gone): on its feet again, the legs taking what is left of the motion
    if deep < d_out and (W["pit"].x < 0.45 or deep < 0.6 * d_out):
        y0, v0, vy0 = S.y, S.v, W["vy"]
        S.swim = None
        leave_ladder(S, ch, terrain_w)
        S.v = v0
        S.standing = False
        S.hop.x = clamp(y0 - (S.g_ref.x + ch["rootHeight"]), -0.45 * ch["rootHeight"], 0.6 * ch["rootHeight"])
        S.hop.v = clamp(vy0, -2, 2)
        S.t -= dt
        return step_ground(S, ch, inp, st, terrain_w, dt, _b._upper)
    # how hard it swims, and the stroke: one arm, then the other
    shallow = smooth(d_out, float_depth(ch) + 0.35 * k, deep)
    W["k"] += (clamp(inp.get("speed") or 0, 0, Q["v"]) / Q["v"] * (0.35 + 0.65 * shallow) - W["k"]) * decay(2.2, dt)
    P = lerp(1.9, 1.15, W["k"]) * math.sqrt(k)
    va = S.v
    S.phase = frac(S.phase + dt / P)
    S.v += 1.6 * (W["k"] * Q["v"] * (1 + 0.30 * math.cos(2 * TAU * S.phase)) - S.v) * dt
    S.a += ((S.v - va) / dt - S.a) * decay(30, dt)
    # up and down: the water pushed aside, the weight, the water's drag, and what the swimmer adds to keep its place
    pit = W["pit"].x
    cp, sn = math.cos(pit), math.sin(pit)
    th = 0.24 * k
    up2 = T["len"] + T["neck"] + 2 * T["headR"]
    top_of = cp * up2 + 0.5 * th * abs(sn)
    top = S.y + top_of
    bot = S.y - max(cp, 0) * ch["rootHeight"] - 0.5 * th * abs(sn)
    under = clamp((wy - bot) / (top - bot), 0, 1)
    dive = clamp(inp.get("dive") or 0, 0, max(0, deep - 0.6 * k))
    yT = wy - dive if dive > 0.25 * k else wy + lerp(0.22, 0.13, abs(sn)) * k - top_of
    Lm = (0.30 + 0.45 * max(W["k"], 0.4)) * G * under
    lift = clamp(G * (1 - under / Q["density"]) + 10 * (yT - S.y) - 5 * W["vy"], -Lm, Lm)
    W["vy"] += (G * (under / Q["density"] - 1) + lift - under * (lerp(0.9, 2.4, abs(sn)) * W["vy"] * abs(W["vy"]) + 1.2 * W["vy"])) * dt
    W["work"] = abs(lift) / G
    S.y += W["vy"] * dt
    if S.y < floor + 0.30 * k:
        S.y = floor + 0.30 * k
        W["vy"] = max(W["vy"], 0)
    S.last_y = S.y
    S.g_ref.x = floor
    S.standing = False
    W["sub"] = under
    # lying along the surface when under way, upright when not; nose down to go down
    go = smooth(0.10, 0.45, S.v / Q["v"]) * shallow
    pT = lerp(0.10, 1.30, go)
    if dive > 0.25 * k:
        pT += clamp((S.y - yT) * 1.2, -0.5, 0.5) * go
    W["pit"].step(pT, 4.5, 1, dt)
    S.x += S.v * dt
    S.px += hc * S.v * dt
    S.pz += hs * S.v * dt
    S.lean.step(0, 10, 1, dt)
    S.flinch.step(0, 14, 0.5, dt)
    S.armed.step(0, 14, 1, dt)
    S.pack.step(0, 30, 0.4, dt)
    if S.ammo is None and ch["mount"].get("kit"):           # (a body that has been in the water from the start)
        S.ammo = _b.full_ammo(ch["mount"]["kit"], ch)
    _b._fire_control(S, ch, {"fire": False}, dt)
    # the body
    pit = W["pit"].x
    cp, sn = math.cos(pit), math.sin(pit)
    u, f = [sn, cp, 0], [cp, -sn, 0]
    tread = 1 - go
    bob_y = 0.02 * k * tread * math.sin(TAU * 2 * S.phase)
    root = [S.x, S.y + bob_y, 0]
    chest = _add(root, _mul(u, T["len"]))
    ha = pit - 0.62 * sn * go
    head = [chest[0] + math.sin(ha) * (T["neck"] + T["headR"] * 0.7), chest[1] + math.cos(ha) * (T["neck"] + T["headR"] * 0.7), 0]
    roll = 0.45 * go * math.sin(TAU * S.phase)
    arms, legs = [], []
    for i in range(2):
        sd = 1 if i == 0 else -1
        q = frac(S.phase + 0.5 * i)
        sh = _add(_add(chest, _mul(u, -0.04)), _add(_mul(f, sd * T["shoulderW"] * math.sin(roll)), [0, 0, sd * T["shoulderW"] * math.cos(roll)]))
        # the pull under the body, from as far ahead as the arm goes to the hip; then back over the water, elbow high
        if q < 0.55:
            a2 = q / 0.55
            al = lerp(0.60, -0.50, smooth(0, 1, a2))
            dp = 0.10 + 0.26 * math.sin(math.pi * a2)
            lat = 0.10
        else:
            a2 = (q - 0.55) / 0.45
            al = lerp(-0.50, 0.60, smooth(0, 1, a2))
            dp = 0.02 - 0.16 * math.sin(math.pi * a2)
            lat = 0.22
        crawl = _add(_add(sh, _mul(u, al * k)), _add(_mul(f, dp * k), [0, 0, sd * lat * k]))
        # treading: the hands scull out and in, in front of the chest
        sc = math.sin(TAU * W["t"] / (1.1 * math.sqrt(k)) + i * math.pi)
        scull = _add(_add(sh, _mul(u, -0.12 * k)), _add(_mul(f, (0.26 + 0.04 * sc) * k), [0, 0, sd * (0.26 + 0.14 * sc) * k]))
        mid, end = ik2(sh, _lerp3(scull, crawl, go), A["upper"], A["lower"], _add(_mul(f, -0.5), _add(_mul(u, -0.3), [0, 0, sd * 0.9])))
        arms.append({"shoulder": sh, "elbow": mid, "hand": end, "side": sd})
    for i in range(2):
        ld = ch["legs"][i]
        F, at = ld["foot"], ld["attach"]
        hip = _add(_add(root, _mul(f, at[0])), _add(_mul(u, at[1]), [0, 0, at[2]]))
        # under way the legs beat, three beats to an arm's stroke; treading they push down by turns, knees coming up
        beat = math.sin(TAU * 3 * S.phase + i * math.pi)
        push = math.sin(TAU * W["t"] / (0.9 * math.sqrt(k)) + i * math.pi)
        kk = lerp(0.42 * push + 0.20, 0.26 * beat, go)
        reach = lerp(0.80 + 0.12 * push, 0.95 - 0.04 * beat, go) * (ld["upper"] + ld["lower"])
        dl = _add(_mul(u, -math.cos(kk)), _mul(f, math.sin(kk)))
        ankle = _add(hip, _mul(dl, reach))
        kmid, kend = ik2(hip, ankle, ld["upper"], ld["lower"], _add(f, [0, 0, ld["side"] * 0.2]))
        fd = _sub(kend, kmid)
        fd = _mul(fd, 1 / (_len(fd) or 1))
        fd2 = _add(_mul(fd, lerp(0.75, 1, go)), _mul(f, lerp(0.65, 0, go)))      # toes pointed when beating, feet flat when treading
        fd2 = _mul(fd2, 1 / (_len(fd2) or 1))
        ball = _add(kend, _mul(fd2, math.sqrt(F["fb"] * F["fb"] + F["ah"] * F["ah"])))
        legs.append({"hip": hip, "knee": kmid, "ankle": kend, "heel": _add(kend, _mul([-fd2[1], fd2[0], 0], -F["hb"])), "toe": _add(ball, _mul(fd2, F["toe"])),
                     "ball": ball, "planted": False, "target": None, "side": ld["side"]})
    kit = _b.held_kit(S, ch)
    props = []
    if kit:
        for i, kind in enumerate(kit["props"]):
            Hh = _b.hold_of(S, ch, kind)
            pl = _b._mix_place(_b._stow_place(kind, i, root, u, f, 0), _b._ready_place(kind, i, chest, u, f, 0, 0, ch, False, Hh), S.armed.x)
            w = _b.prop_at(kind, pl["o"], pl["th"], pl["z"], pl.get("yaw") or 0, ch, Hh["fore"] if Hh else 0, pl.get("roll") or 0)
            w["stow"] = 1 - S.armed.x
            if not (S.ammo[i] > 0):
                _b.unload(w, ch)
            props.append(w)
    S.local = {"kind": "biped", "heading": S.h, "root": root, "pitch": 0, "lean": pit, "legs": legs, "crouch": 0, "pack": 0, "chest": chest, "head": head,
               "gaze": [math.cos(0.25 * tread), math.sin(0.25 * tread), 0], "arms": arms, "u": u, "f": f, "props": props, "swim": True}
    S.pose = pose_to_world(S.local, (S.x, S.px, S.pz, hc, hs))
    S.stats = {"period": P, "stride": S.v * P, "v": S.v, "sub": under, "depth": deep, "work": W["work"],
               "gait": "Under water" if dive > 0.25 * k and under >= 1 else "Swimming" if go > 0.5 else "Treading water"}
    return S.pose


def step_fish(S, ch, inp, st, terrain_w, dt):
    """A fish: a wave of bending that runs down the body and grows towards the tail, one beat for every stretch of
    water of a fixed share of its length.  With no water given it is in water everywhere; where the water is too
    shallow it lies on its side.  Inputs: speed, steer or heading, depth (metres above the bottom), dart, bite, die."""
    Fp, L = ch["fish"], ch["L"]
    n = Fp["n"]
    if S.swim is None:
        S.swim = {"vm": 0.0, "bend": Spring(0.0), "dart": 0.0, "vy": 0.0, "dead": False, "turn": 1}
    W = S.swim
    S.t += dt
    if given(inp.get("die")) and not W["dead"]:
        W["dead"] = True
        S.events.append({"type": "die"})
    w0 = S.water(S.px, S.pz) if S.water else 1e9
    wy = -1e9 if w0 is None else w0
    kv = clamp(S.v / ch["vmax"], 0, 1)
    om_max = lerp(4.0, 2.2, kv)
    heading = inp.get("heading")
    he = wrap_pi(heading - S.h) if heading is not None else 0.0
    om_t = 0.0 if W["dead"] else clamp(he * 4, -om_max, om_max) if heading is not None else clamp(inp.get("steer") or 0, -1, 1) * om_max
    S.om += (om_t - S.om) * decay(8, dt)
    S.h = wrap_pi(S.h + S.om * dt)
    hc, hs = math.cos(S.h), math.sin(S.h)

    def to_w(p):
        x, z = p[0] - S.x, p[2]
        return [S.px + x * hc - z * hs, p[1], S.pz + x * hs + z * hc]

    floor = terrain_w(S.px, S.pz)
    r = 0.5 * Fp["deep"] * L
    room = wy - floor
    strand = room < 2.2 * r
    W["vm"] += ((0 if W["dead"] else clamp(inp.get("speed") or 0, 0, 0.08 * ch["vmax"] if strand else ch["vmax"])) - W["vm"]) * decay(8 if strand else 3, dt)
    if given(inp.get("dart")) and not strand and not W["dead"] and W["dart"] <= 0:
        W["dart"] = 0.35
        W["turn"] = -1 if S.om < 0 else 1
        S.events.append({"type": "dart"})
    darting = W["dart"] > 0
    vt = Fp["burst"] * ch["vmax"] if darting else W["vm"]
    va = S.v
    if darting:
        W["dart"] -= dt
    # the beat: as often as the speed asks, a fixed stretch of water a beat; hanging still, slow and small
    fq = 0.0 if W["dead"] else 3.0 if strand else max(Fp["idle"], max(vt, S.v) / (Fp["stride"] * L))
    S.phase = frac(S.phase + fq * dt)
    S.v += (12 if darting else 3) * (vt * (1 + 0.2 * math.cos(2 * TAU * S.phase)) - S.v) * dt
    S.a += ((S.v - va) / dt - S.a) * decay(30, dt)
    if strand:
        W["vy"] -= G * dt
        S.y += W["vy"] * dt
        if S.y < floor + 0.5 * Fp["wide"] * L:
            S.y = floor + 0.5 * Fp["wide"] * L
            W["vy"] = 0.0
        vy = 0.0
    else:
        depth = inp.get("depth")
        yT = wy - 0.4 * r if W["dead"] else clamp(floor + (min(0.5 * room, 3 * L) if depth is None else depth), floor + r, wy - r)
        vyM = 0.25 if W["dead"] else 0.5 * ch["vmax"] * (0.3 + 0.7 * min(1, S.v / (0.3 * ch["vmax"]) + 0.3))
        vy = clamp((yT - S.y) * 2.5, -vyM, vyM)
        S.y = clamp(S.y + vy * dt, floor + (0.5 * Fp["wide"] * L if W["dead"] else r), max(wy - (0.4 * r if W["dead"] else r), floor + r))
        W["vy"] = 0.0
    S.last_y = S.y
    S.g_ref.x = floor
    S.standing = False
    S.pitch.step(0 if W["dead"] or strand else clamp(math.atan2(vy, max(S.v, 0.25 * ch["vmax"])), -0.9, 0.9), 8, 1, dt)
    S.bank.step(math.pi if W["dead"] else 1.45 if strand else clamp(S.v * S.om / G * 1.2, -0.6, 0.6), 2 if W["dead"] else 8, 1, dt)
    W["bend"].step(clamp(S.om * 0.22, -0.7, 0.7) + (1.1 * W["turn"] * math.sin(math.pi * clamp(1 - W["dart"] / 0.35, 0, 1)) if darting else 0), 14, 0.8, dt)
    S.jaw.step(0, 18, 0.6, dt)
    bite = given(inp.get("bite"))
    if bite and not W["dead"]:
        S.jaw.v += 22
    cpi, spi = math.cos(S.pitch.x), math.sin(S.pitch.x)
    cr, sr = math.cos(S.bank.x), math.sin(S.bank.x)
    S.x += S.v * cpi * dt
    S.px += hc * S.v * cpi * dt
    S.pz += hs * S.v * cpi * dt
    # the body: links of one length, each turned from the line of travel by the wave where it is, and by the turn
    kw = max(kv, clamp(vt / ch["vmax"], 0, 1))
    live = 1 - (st.get("still") or 0)
    amp = 0.0 if W["dead"] else Fp["amp"] * (0.5 if strand else lerp(0.22 * live, 0.6 + 0.4 * kw, smooth(0.02, 0.15, kw)) + 0.4 * clamp((vt - S.v) / ch["vmax"], 0, 1))
    seg = L / n
    raw = [[0.0, 0.0, 0.0]]
    wr = wi = 0.0
    for i in range(n):
        s2 = (i + 0.5) / n
        en = 0.45 + 0.55 * s2 if Fp["wave"] > 1.4 else 0.10 + 0.90 * s2 * s2
        th = amp * en * math.sin(TAU * (S.phase - Fp["wave"] * s2)) + W["bend"].x * (s2 - 0.35)
        raw.append([raw[i][0] - seg * math.cos(th), 0.0, raw[i][2] - seg * math.sin(th)])
        en *= 1 + Fp["tail"] * n if i == n - 1 else 1
        wr += en * math.cos(TAU * Fp["wave"] * s2)
        wi += en * math.sin(TAU * Fp["wave"] * s2)
    sway = seg * amp * math.sqrt(wr * wr + wi * wi)
    # carried at the point a third of the way along, where the body is heaviest
    ci = 0.35 * n
    c0 = int(math.floor(ci))
    ct = ci - c0
    cx = lerp(raw[c0][0], raw[c0 + 1][0], ct)
    cz = lerp(raw[c0][2], raw[c0 + 1][2], ct)
    root = [S.x, S.y, 0]
    ax, up, lat = [cpi, spi, 0], [-spi * cr, cpi * cr, -sr], [spi * sr, -cpi * sr, cr]

    def at(fw, u2, z):
        return [root[0] + ax[0] * fw + up[0] * u2 + lat[0] * z, root[1] + ax[1] * fw + up[1] * u2 + lat[1] * z, root[2] + up[2] * u2 + lat[2] * z]

    spine = [at(p[0] - cx, 0, p[2] - cz) for p in raw]
    tl = _sub(spine[n], spine[n - 1])
    tll = _len(tl) or 1
    hov = 1 - smooth(0.05, 0.4, kv)
    brake = clamp((S.v - vt) / ch["vmax"], 0, 1)
    opn = 1.2 if W["dead"] else 0.30 + 0.55 * hov * (0.6 + 0.4 * live * math.sin(TAU * S.t * 1.6)) + 0.9 * brake
    i25, i42 = int(math.floor(0.25 * n)), int(math.floor(0.42 * n))
    pb = _lerp3(spine[i25], spine[i25 + 1], 0.25 * n - i25)
    db = _lerp3(spine[i42], spine[i42 + 1], 0.42 * n - i42)

    def fin(sd):
        b = _add(_add(pb, _mul(lat, sd * 0.45 * Fp["wide"] * L)), _mul(up, -0.25 * Fp["deep"] * L))
        return [b, _add(b, _add(_mul(ax, -0.15 * L * math.cos(opn)), _add(_mul(lat, sd * 0.15 * L * math.sin(opn)), _mul(up, -0.03 * L))))]

    pose = {"kind": "fish", "root": root, "pitch": S.pitch.x, "roll": S.bank.x, "crouch": 0, "pack": 0, "lean": 0, "legs": [], "axis": ax, "up": up, "spine": spine, "swim": not strand,
            "fins": {"tail": [spine[n], _add(spine[n], _mul(tl, Fp["tail"] * L / tll))],
                     "dorsal": [_add(db, _mul(up, 0.5 * Fp["deep"] * L)), _add(db, _add(_mul(up, (0.5 + Fp["fin"]) * Fp["deep"] * L), _mul(ax, -0.10 * L)))],
                     "right": fin(1), "left": fin(-1)},
            "eye": _add(_lerp3(spine[0], spine[1], 0.8), _mul(up, 0.16 * Fp["deep"] * L)), "mouth": spine[0], "jaw": clamp(S.jaw.x, 0, 1)}
    pose["mounts"] = [{"joint": spine[1], "base": spine[1], "tip": spine[0], "dir": ax, "flash": 0, "side": 0}]
    if bite and not W["dead"]:
        S.events.append({"type": "bite", "pos": to_w(spine[0]), "dir": [hc * cpi, spi, hs * cpi]})
    pose["heading"] = S.h
    S.local = pose
    S.stats = {"period": 1 / fq if fq > 0 else 0, "stride": S.v / fq if fq > 0 else 0, "v": S.v, "beat": fq, "sway": 2 * sway,
               "St": fq * 2 * sway / S.v if S.v > 0.05 else 0, "depth": room,
               "gait": "Dead" if W["dead"] else "Stranded" if strand else "Darting" if darting else "Swimming" if W["vm"] > 0.05 * ch["vmax"] else "Hovering"}
    S.pose = pose_to_world(S.local, (S.x, S.px, S.pz, hc, hs))
    return S.pose
