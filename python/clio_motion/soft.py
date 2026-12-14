# Copyright 2026 Daniel Sandner. Licensed under the Apache License, Version 2.0 (see LICENSE). SPDX-License-Identifier: Apache-2.0
"""Bodies with no legs, on land: a snake, a worm and a blob.  A port of the JavaScript reference (js/core.js).

A snake and a worm lie along the path their head has taken.  The snake lays itself in bends along that path and
slides through them, so the bends stay where they are on the ground; the worm goes by a wave of shortening that
runs back along it, its short, thick links standing still on the ground.  A blob is a handful of points drawn
back to their places in its own shape (shape matching), which rolls, sags, flattens when it lands and wobbles.
"""
import math

from .kernel import G, TAU, Spring, clamp, decay, frac, lerp, smooth, wrap_pi
from .water import _add, _len, _lerp3, _mul, _sub, given

_cbrt = getattr(math, "cbrt", None) or (lambda x: x ** (1.0 / 3.0))


def _trail_at(W, hx, hz, hc, hs, s2):
    """A point on the head's path, s2 behind the head (ahead of it: straight on)."""
    T, ds, d0 = W["trail"], W["ds"], W["d0"]
    if s2 <= 0:
        return [hx - s2 * hc, hz - s2 * hs]
    if s2 <= d0:
        return [lerp(hx, T[0][0], s2 / d0), lerp(hz, T[0][1], s2 / d0)]
    q = (s2 - d0) / ds
    k = min(int(math.floor(q)), len(T) - 2)
    t = q - k
    return [lerp(T[k][0], T[k + 1][0], t), lerp(T[k][1], T[k + 1][1], t)]


def step_worm(S, ch, inp, st, terrain_w, dt):
    """A snake (``worm.side`` 1) or a worm (0).  Inputs: speed, steer or heading, bite (a snake's strike), die."""
    Wp, L = ch["worm"], ch["L"]
    n = Wp["n"]
    seg = L / n
    if S.worm is None:
        S.worm = {"trail": None, "ds": 0.5 * seg, "d0": 0.0, "u": 0.0, "dead": False, "strike": 0.0, "struck": False, "limp": Spring(0.0)}
    W = S.worm
    S.t += dt
    if given(inp.get("die")) and not W["dead"]:
        W["dead"] = True
        S.events.append({"type": "die"})
    kv = clamp(S.v / ch["vmax"], 0, 1)
    om_max = (lerp(2.2, 1.4, kv) if Wp["side"] else 0.9) * (0.6 if S.v < 0.02 * ch["vmax"] else 1)
    heading = inp.get("heading")
    he = wrap_pi(heading - S.h) if heading is not None else 0.0
    om_t = 0.0 if W["dead"] else clamp(he * 4, -om_max, om_max) if heading is not None else clamp(inp.get("steer") or 0, -1, 1) * om_max
    S.om += (om_t - S.om) * decay(8, dt)
    S.h = wrap_pi(S.h + S.om * dt)
    hc, hs = math.cos(S.h), math.sin(S.h)
    va = S.v
    vT = 0.0 if W["dead"] or W["strike"] > 0 else clamp(inp.get("speed") or 0, 0, ch["vmax"])
    aM = 2.5 * ch["vmax"]
    S.v += clamp(vT - S.v, -aM * dt, aM * dt)
    S.a += ((S.v - va) / dt - S.a) * decay(30, dt)
    adv = S.v * dt
    S.x += adv
    S.px += hc * adv
    S.pz += hs * adv
    W["u"] += adv
    # the path the head has taken, laid down a step at a time
    T = W["trail"]
    M2 = 4 * n + 6
    if T is None:
        T = W["trail"] = [[S.px - (k + 1) * W["ds"] * hc, S.pz - (k + 1) * W["ds"] * hs] for k in range(M2)]
        W["d0"] = W["ds"]
    W["d0"] = math.sqrt((S.px - T[0][0]) * (S.px - T[0][0]) + (S.pz - T[0][1]) * (S.pz - T[0][1]))
    while W["d0"] >= 2 * W["ds"]:
        T.pop()
        T.insert(0, [T[0][0] + (S.px - T[0][0]) * W["ds"] / W["d0"], T[0][1] + (S.pz - T[0][1]) * W["ds"] / W["d0"]])
        W["d0"] -= W["ds"]
    if W["d0"] < 1e-9:
        W["d0"] = 1e-9
    # a strike: the front of the body straightens and the head shoots forward, then draws back
    if given(inp.get("bite")) and Wp["strike"] and not W["dead"] and W["strike"] <= 0:
        W["strike"] = 0.42
        W["struck"] = False
    sq = 0.0
    if W["strike"] > 0:
        W["strike"] -= dt
        qs = clamp(1 - W["strike"] / 0.42, 0, 1)
        sq = smooth(0.18, 0.36, qs) * (1 - smooth(0.45, 1, qs))
    S.jaw.step(1 if sq > 0.3 else 0, 30, 0.7, dt)
    W["limp"].step(1 if W["dead"] else 0, 4, 1, dt)
    limp = clamp(W["limp"].x, 0, 1)
    live = (1 - (st.get("still") or 0)) * (1 - limp)
    idle = (1 - smooth(0.03, 0.2, kv)) * live
    lam, r0 = L / Wp["waves"], Wp["thick"] * L
    spine, radii = [], []
    a = Wp["amp"]

    def at(sT, off):
        # a point on the path, sT behind the head, off to its left-hand side
        c = _trail_at(W, S.px, S.pz, hc, hs, sT)
        f = _trail_at(W, S.px, S.pz, hc, hs, sT - 0.5 * W["ds"])
        b2 = _trail_at(W, S.px, S.pz, hc, hs, sT + 0.5 * W["ds"])
        tx, tz = f[0] - b2[0], f[1] - b2[1]
        tl = math.sqrt(tx * tx + tz * tz) or 1
        return [c[0] - off * tz / tl, 0.0, c[1] + off * tx / tl]

    if Wp["side"]:
        A = Wp["amp"] * L
        kap = 1 / math.sqrt(1 + 0.5 * math.pow(TAU * A / lam, 2))
        s0 = -Wp["strike"] * L * sq

        def off_at(sT, sg):
            return A * (0.25 + 0.75 * smooth(0, 0.3, sg)) * (1 - 0.8 * sq * (1 - smooth(0.2, 0.6, sg))) * (1 - 0.5 * limp) * math.sin(TAU * (W["u"] - sT) / lam)

        prev, sA = None, 0.0
        for i in range(n + 1):
            sg = i / n
            if i == 0:
                sA = s0
                P = at(sA, off_at(sA, 0))
            else:
                sA += seg * kap
                for _ in range(2):
                    P = at(sA, off_at(sA, sg))
                    sA += seg - math.sqrt(math.pow(P[0] - prev[0], 2) + math.pow(P[2] - prev[2], 2))
                P = at(sA, off_at(sA, sg))
                dxp, dzp = P[0] - prev[0], P[2] - prev[2]
                dl = math.sqrt(dxp * dxp + dzp * dzp) or 1
                P = [prev[0] + dxp * seg / dl, 0.0, prev[2] + dzp * seg / dl]       # links keep their length exactly
            radii.append(r0 * (lerp(0.85, 1, sg / 0.08) if sg < 0.08 else 1 if sg < 0.6 else lerp(1, 0.22, (sg - 0.6) / 0.4)))
            spine.append(P)
            prev = P
        fq = S.v / lam
        stride_now = lam
        S.phase = frac(W["u"] / lam)
    else:
        fq = S.v / (a * lam)
        S.phase = frac(S.phase + fq * dt)
        stride_now = a * lam
        quest = 0.05 * L * idle * math.sin(TAU * S.t / 2.3)
        for i in range(n + 1):
            xi = i * seg
            th = TAU * (xi / lam - S.phase)
            sg2 = i / n
            strc = 1 + a * math.sin(th) * (1 - 0.6 * limp)
            P = at(xi - a * lam / TAU * math.cos(th) * (1 - 0.6 * limp), quest * math.pow(1 - smooth(0, 0.3, sg2), 2))
            radii.append(r0 * (lerp(0.7, 1, sg2 / 0.1) if sg2 < 0.1 else lerp(1, 0.55, (sg2 - 0.85) / 0.15) if sg2 > 0.85 else 1) / math.sqrt(strc))
            spine.append(P)
    # on the ground, the head carried a little above it (higher when it stops to look about, and to strike)
    lift = Wp["head"] * L * (0.5 + 0.5 * idle + 0.8 * sq) * (1 - limp)
    for i in range(n + 1):
        sg3 = i / n
        spine[i][1] = terrain_w(spine[i][0], spine[i][2]) + radii[i] + lift * math.pow(1 - smooth(0, 0.22 if Wp["side"] else 0.3, sg3), 2)
    hd = _sub(spine[0], spine[1])
    hd = _mul(hd, 1 / (_len(hd) or 1))
    up = [0, 1, 0]
    latv = [hd[1] * up[2] - hd[2] * up[1], hd[2] * up[0] - hd[0] * up[2], hd[0] * up[1] - hd[1] * up[0]]
    latv = _mul(latv, 1 / (_len(latv) or 1))
    ci = int(math.floor(0.4 * n))
    root = list(spine[ci])
    mouth = _add(spine[0], _mul(hd, radii[0]))
    # a snake's tongue comes out now and then, more often when it has stopped
    tq = frac(S.t / (1.3 + 1.2 * kv))
    tongue = 0.045 * L * math.sin(math.pi * tq / 0.25) * (0.75 + 0.25 * math.sin(TAU * 9 * S.t)) * (1 - (st.get("still") or 0)) if Wp["side"] and not W["dead"] and sq < 0.05 and tq < 0.25 else 0
    if W["strike"] > 0 and not W["struck"] and sq > 0.95:
        W["struck"] = True
        S.events.append({"type": "bite", "pos": list(mouth), "dir": [hd[0], hd[1], hd[2]]})
    S.y = S.last_y = root[1]
    S.g_ref.x = terrain_w(S.px, S.pz)
    S.standing = S.v < 0.02 * ch["vmax"]
    pose = {"kind": "worm", "root": root, "pitch": 0, "crouch": 0, "pack": 0, "lean": 0, "legs": [], "axis": hd, "up": up, "side": latv, "spine": spine, "radii": radii,
            "eye": _add(_lerp3(spine[0], spine[1], 0.25), _mul(up, 0.55 * radii[0])), "mouth": mouth, "jaw": clamp(S.jaw.x, 0, 1), "tongue": tongue, "heading": S.h}
    pose["mounts"] = [{"joint": spine[1], "base": spine[1], "tip": spine[0], "dir": hd, "flash": 0, "side": 0}]
    S.stats = {"period": 1 / fq if fq > 0 else 0, "stride": stride_now, "v": S.v, "beat": fq,
               "gait": "Dead" if W["dead"] else "Striking" if W["strike"] > 0 else "Still" if S.v < 0.02 * ch["vmax"] else "Slithering" if Wp["side"] else "Squeezing along"}
    S.local = pose
    S.pose = pose
    return pose


def _blob_q():
    q = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    k = 1 / math.sqrt(3)
    for a in (-1, 1):
        for b in (-1, 1):
            for c in (-1, 1):
                q.append([a * k, b * k, c * k])
    return q


BLOB_Q = _blob_q()


def step_blob(S, ch, inp, st, terrain_w, dt):
    """A blob.  Inputs: speed, steer or heading, jump (a hop: True, or the part of a full one), bite, die."""
    Bp = ch["blob"]
    r = Bp["r"]
    rp = 0.42 * r
    N = len(BLOB_Q)
    if S.blob is None:
        g0 = terrain_w(S.px, S.pz)
        S.blob = {"x": [[S.px + (r - rp) * q[0], g0 + r + (r - rp) * q[1], S.pz + (r - rp) * q[2]] for q in BLOB_Q], "v": [[0.0, 0.0, 0.0] for _ in BLOB_Q],
                  "roll": 0.0, "air": 0.0, "vyTop": 0.0, "dead": False, "hopT": 0.0, "flat": Spring(0.0), "dist": 0.0}
    W = S.blob
    S.t += dt
    if given(inp.get("die")) and not W["dead"]:
        W["dead"] = True
        S.events.append({"type": "die"})
    om_max = 2.4
    heading = inp.get("heading")
    he = wrap_pi(heading - S.h) if heading is not None else 0.0
    om_t = 0.0 if W["dead"] else clamp(he * 4, -om_max, om_max) if heading is not None else clamp(inp.get("steer") or 0, -1, 1) * om_max
    S.om += (om_t - S.om) * decay(6, dt)
    S.h = wrap_pi(S.h + S.om * dt)
    hc, hs = math.cos(S.h), math.sin(S.h)
    vT = 0.0 if W["dead"] else clamp(inp.get("speed") or 0, 0, ch["vmax"])
    # a hop: it gathers itself flat, then throws itself up and forward
    jmp = inp.get("jump")
    if given(jmp) and not W["dead"] and W["hopT"] <= 0 and W["air"] < 0.05:
        W["hopT"] = 0.16
    launch = 0.0
    if W["hopT"] > 0:
        W["hopT"] -= dt
        if W["hopT"] <= 0:
            launch = 1.25 * math.sqrt(2 * G * Bp["hop"] * r * (1 if jmp is True or not given(jmp) else clamp(jmp, 0.3, 1)))
    W["flat"].step(0.45 if W["dead"] else 0.4 if W["hopT"] > 0 else 0, 22, 0.8, dt)
    nsub = max(1, int(math.ceil(dt * 120 - 1e-6)))
    h = dt / nsub
    c, vc, on_g = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0], 0
    X, V = W["x"], W["v"]
    for sub2 in range(nsub):
        c, vc = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
        for i in range(N):
            for k in range(3):
                c[k] += X[i][k] / N
                vc[k] += V[i][k] / N
        # it rolls on its skin: the shape turns about the axis across the way it is going, as fast as the ground goes by
        vf = vc[0] * hc + vc[2] * hs
        W["roll"] = wrap_pi(W["roll"] - vf / r * h)
        cr, sr = math.cos(W["roll"]), math.sin(W["roll"])
        fl = 1 - W["flat"].x
        wd = 1 / math.sqrt(fl)
        q = []
        Apq = [[0.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]
        for i in range(N):
            b = BLOB_Q[i]
            x1, y1, z1 = (b[0] * cr - b[1] * sr) * wd, (b[0] * sr + b[1] * cr) * fl, b[2] * wd
            qi = [(r - rp) * (x1 * hc - z1 * hs), (r - rp) * y1, (r - rp) * (x1 * hs + z1 * hc)]
            q.append(qi)
            for j in range(3):
                for k in range(3):
                    Apq[j][k] += (X[i][j] - c[j]) * qi[k]
        # how the whole body is squashed or stretched just now, its volume kept
        qq = N * (r - rp) * (r - rp) / 3
        A = [[Apq[j][k] / qq for k in range(3)] for j in range(3)]
        det = (A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0])
               + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]))
        vs = 1 / _cbrt(clamp(det, 0.2, 5))
        gv = Bp["give"]
        far = 0.0
        for j in range(3):
            for k in range(3):
                A[j][k] = A[j][k] * vs - (1 if j == k else 0)
                far += A[j][k] * A[j][k]
        far = math.sqrt(far)
        gv *= 0.9 / far if far > 0.9 else 1
        for j in range(3):
            for k in range(3):
                A[j][k] = gv * A[j][k] + (1 if j == k else 0)
        # it drives itself along while any of it is on the ground
        drive = clamp((vT - vf) * 5, -0.8 * G, 0.8 * G) if on_g > 0 or (sub2 == 0 and W["air"] < 0.5) else 0.0
        on_g = 0
        for i in range(N):
            Xi, Vi, qg = X[i], V[i], q[i]
            g = [c[0] + A[0][0] * qg[0] + A[0][1] * qg[1] + A[0][2] * qg[2], c[1] + A[1][0] * qg[0] + A[1][1] * qg[1] + A[1][2] * qg[2],
                 c[2] + A[2][0] * qg[0] + A[2][1] * qg[1] + A[2][2] * qg[2]]
            gy = terrain_w(Xi[0], Xi[2]) + rp
            low = Xi[1] <= gy + 0.02 * r
            for k in range(3):
                Vi[k] += (Bp["stiff"] * (g[k] - Xi[k]) - Bp["damp"] * (Vi[k] - vc[k])) * h
            Vi[1] -= G * h
            Vi[0] += drive * hc * h
            Vi[2] += drive * hs * h
            if low:
                on_g += 1
            if launch > 0 and sub2 == 0:
                Vi[1] += launch
                Vi[0] += 0.5 * vT * hc
                Vi[2] += 0.5 * vT * hs
            Xi[0] += Vi[0] * h
            Xi[1] += Vi[1] * h
            Xi[2] += Vi[2] * h
            gy = terrain_w(Xi[0], Xi[2]) + rp
            if Xi[1] < gy:
                # the ground: no going into it, and a grip on it - sideways across the way it rolls, altogether when it is dead
                Xi[1] = gy
                if Vi[1] < 0:
                    Vi[1] = 0.0
                vl = -Vi[0] * hs + Vi[2] * hc
                grip = decay(14 if W["dead"] else 9, h)
                vfp = Vi[0] * hc + Vi[2] * hs
                vl -= vl * grip
                if W["dead"] or vT < 0.02:
                    vfp -= vfp * decay(10 if W["dead"] else 4, h)
                Vi[0] = vfp * hc - vl * hs
                Vi[2] = vfp * hs + vl * hc
        if launch > 0 and sub2 == 0:
            S.events.append({"type": "jump"})
    c, vc = [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
    for i in range(N):
        for k in range(3):
            c[k] += X[i][k] / N
            vc[k] += V[i][k] / N
    # in the air, and coming down
    was_air = W["air"] > 0.5
    floor_y = terrain_w(c[0], c[2])
    if on_g == 0:
        W["air"] = min(1, W["air"] + dt / 0.05)
        W["vyTop"] = min(W["vyTop"], vc[1])
    else:
        if was_air:
            S.events.append({"type": "impact", "v": -W["vyTop"], "drop": W["vyTop"] * W["vyTop"] / (2 * G), "hard": clamp(-W["vyTop"] / math.sqrt(2 * G * 6 * r), 0, 1.5)})
        W["air"] = 0.0
        W["vyTop"] = 0.0
    va = S.v
    S.v = vc[0] * hc + vc[2] * hs
    S.a += ((S.v - va) / dt - S.a) * decay(30, dt)
    W["dist"] += S.v * dt
    S.phase = frac(W["dist"] / (TAU * r))
    S.px, S.pz = c[0], c[2]
    S.x += S.v * dt
    S.y = S.last_y = c[1]
    S.g_ref.x = floor_y
    S.standing = abs(S.v) < 0.03
    ext = [0.0, 0.0, 0.0]
    for i in range(N):
        dxb, dzb = X[i][0] - c[0], X[i][2] - c[2]
        ext[0] = max(ext[0], abs(dxb * hc + dzb * hs))
        ext[1] = max(ext[1], abs(X[i][1] - c[1]))
        ext[2] = max(ext[2], abs(-dxb * hs + dzb * hc))
    size = [ext[0] + rp, ext[1] + rp, ext[2] + rp]
    ax, up, latv = [hc, 0, hs], [0, 1, 0], [-hs, 0, hc]
    S.jaw.step(0, 18, 0.6, dt)
    if given(inp.get("bite")) and not W["dead"]:
        S.jaw.v += 22
        S.events.append({"type": "bite", "pos": [c[0] + hc * size[0], c[1], c[2] + hs * size[0]], "dir": [hc, 0, hs]})
    eye_m = [c[0] + hc * 0.72 * size[0], c[1] + 0.35 * size[1], c[2] + hs * 0.72 * size[0]]

    def eye_at(sd):
        return [eye_m[0] + latv[0] * sd * 0.3 * r, eye_m[1], eye_m[2] + latv[2] * sd * 0.3 * r]

    pose = {"kind": "blob", "root": list(c), "pitch": 0, "crouch": 0, "pack": 0, "lean": 0, "legs": [], "axis": ax, "up": up, "side": latv, "pts": [list(p) for p in X], "r": rp, "size": {"long": size[0], "tall": size[1], "wide": size[2]},
            "eye": eye_m, "eyes": [eye_at(1), eye_at(-1)], "mouth": [eye_m[0] + hc * 0.2 * r, eye_m[1] - 0.4 * r, eye_m[2] + hs * 0.2 * r], "jaw": clamp(S.jaw.x, 0, 1), "heading": S.h}
    pose["mounts"] = [{"joint": list(c), "base": list(c), "tip": pose["mouth"], "dir": ax, "flash": 0, "side": 0}]
    S.stats = {"period": TAU * r / abs(S.v) if abs(S.v) > 0.02 else 0, "stride": TAU * r, "v": S.v,
               "gait": "Dead" if W["dead"] else "In the air" if W["air"] > 0.5 else "Gathering" if W["hopT"] > 0 else "Rolling" if abs(S.v) > 0.05 else "Still"}
    S.local = pose
    S.pose = pose
    return pose
