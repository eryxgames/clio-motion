# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Test scenes for Blender: the library drives armatures live, and what Blender then has is measured.

    pip install bpy                                   (Blender as a Python module), or inside Blender:
    python tools/blender/test_scenes.py               blender --background --python tools/blender/test_scenes.py --
        --out DIR        where the .blend files (and pictures) go; left out, a temporary folder
        --only a,b       some of: parade, aim, ground, cloth, falls, flight
        --render         a still of each scene (Cycles, on the processor)

parade   Every character walks (swims, rolls) for 2.5 s.  Measured: how far Blender's bones are from the
         library's joints.
aim      A soldier, a target that goes all the way round him and up and down, standing and then walking one
         way while facing another.  Measured in Blender: the angle between the weapon's bone and the line to the
         target.  The scene turns the body when the target leaves the arc the torso can reach.
ground   Bodies cross a mesh of hills; the library's ground is that mesh.  Measured: planted feet against the
         mesh, how far they slide, and whether any part sinks in.
cloth    A cape on a person: Blender's cloth, pinned at the shoulders, with the body as its collision body.
         Measured: how deep the cape gets into the body's solid parts, with the collision and without.

falls    People pushed over from all sides, one over a log he does not see, one on ice: the C library's bodies
         (passed over, with a word, if the library is not there).  Measured: bones against joints, how deep any
         part gets into the ground, who goes down which way, who is on his feet again.
flight   A person on wings takes off, flies round and comes down.  Measured: bones and wings.

The .blend files have the motion as keys on the bones, so they play with nothing installed.  Exit code 1 if a
measurement is out of bounds."""
import importlib.util
import math
import os
import sys
import tempfile
import time

import bpy
from mathutils import Vector
from mathutils.geometry import intersect_point_line

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
T = os.path.join(ROOT, "templates", "3d") + os.sep


def _load(name):
    spec = importlib.util.spec_from_file_location(name, os.path.join(HERE, name + ".py"))
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


A = _load("clio_motion_blender")
L = _load("clio_motion_live")
cm = L.package()

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]


def opt(name, default=None):
    return argv[argv.index(name) + 1] if name in argv and argv.index(name) + 1 < len(argv) else default


OUT = opt("--out") or tempfile.mkdtemp(prefix="clio_scenes_")
ONLY = (opt("--only") or "parade,aim,ground,cloth,falls,flight").split(",")
RENDER = "--render" in argv
os.makedirs(OUT, exist_ok=True)
FPS = 30
failed = 0


def ok(cond, text):
    global failed
    print(("ok    " if cond else "FAIL  ") + text, flush=True)
    if not cond:
        failed += 1


# ---------------------------------------------------------------- a scene to put things in
def fresh(frames):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 1, frames
    sc.unit_settings.system = "METRIC"
    return sc


def rig(name):
    text = open(T + name + ".rig.json", encoding="utf-8").read()
    return A.build_rig(bpy.context, A.load_rig(text), text)


def material(name, rgb, rough=0.9):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (rgb[0], rgb[1], rgb[2], 1.0)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    if b:
        b.inputs["Base Color"].default_value = (rgb[0], rgb[1], rgb[2], 1.0)
        b.inputs["Roughness"].default_value = rough
    return m


def mesh_object(name, verts, faces, mat=None, smooth=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def floor(size=60.0):
    s = size / 2
    return mesh_object("Floor", [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [(0, 1, 2, 3)], material("floor", (0.55, 0.57, 0.55)))


def camera(eye, at, lens=35.0):
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    bpy.context.collection.objects.link(cam)
    cam.data.lens = lens
    cam.location = eye
    cam.rotation_euler = (Vector(at) - Vector(eye)).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    bpy.context.collection.objects.link(sun)
    sun.data.energy = 3.0
    sun.data.angle = 0.05
    sun.rotation_euler = (math.radians(50), 0.0, math.radians(35))
    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (0.80, 0.84, 0.90, 1.0)
        bg.inputs[1].default_value = 0.9
    bpy.context.scene.world = world
    return cam


def save(name, frame=None):
    sc = bpy.context.scene
    if frame is not None:
        sc.frame_set(frame)
    path = os.path.join(OUT, name + ".blend")
    bpy.ops.wm.save_as_mainfile(filepath=path)
    if RENDER and sc.camera:
        t0 = time.time()
        try:
            sc.render.engine = "CYCLES"
            sc.cycles.samples = 24
            sc.cycles.device = "CPU"
            try:
                sc.cycles.use_denoising = True
            except Exception:
                pass
        except Exception:
            sc.render.engine = "BLENDER_WORKBENCH"
        sc.render.resolution_x, sc.render.resolution_y = 1120, 630
        sc.render.image_settings.file_format = "PNG"
        sc.render.filepath = os.path.join(OUT, name + ".png")
        bpy.ops.render.render(write_still=True)
        print("      picture " + sc.render.filepath + " (%s, %.0f s)" % (sc.render.engine, time.time() - t0), flush=True)
    return path


def bones_off(body):
    """How far Blender has each bone from the library's joint, at most (m), and which."""
    bpy.context.view_layer.update()
    sk, arm = body.sk, body.arm
    worst, where = 0.0, ""
    for jt, f in zip(sk["rig"]["joints"], sk["frames"]):
        d = (arm.matrix_world @ arm.pose.bones[jt["name"]].head - L.to_blender(f["o"])).length
        if d > worst:
            worst, where = d, jt["name"]
    return worst, where


def wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


# ---------------------------------------------------------------- parade: every character, live
def scene_parade():
    names = [n for n in cm.characters() if os.path.exists(T + n + ".rig.json")]
    frames = 75
    fresh(frames)
    floor(90.0)
    bodies = []
    for i, n in enumerate(names):
        row, col = divmod(i, 9)
        b = L.Body(rig(n), x=-5.0 * row, z=(col - 4) * 3.2)
        b.name = n
        bodies.append(b)
    worst, where, t0 = 0.0, "", time.time()
    for f in range(1, frames + 1):
        for b in bodies:
            b.step({"speed": 0.4 * b.ch["vmax"] if f > 8 else 0.0}, 1 / FPS)
            b.apply(f)
        if f % 6 == 0 or f == frames:
            bpy.context.scene.frame_set(f)
            for b in bodies:
                d, w = bones_off(b)
                if d > worst:
                    worst, where = d, "%s %s, frame %d" % (b.name, w, f)
    moved = [b.name for b in bodies if abs(b.S.px + 5.0 * (bodies.index(b) // 9)) < 0.05 and b.ch["vmax"] > 0.5]
    ok(len(bodies) == len(cm.characters()), "parade: all %d characters have a rig and are driven live (%d found)" % (len(cm.characters()), len(bodies)))
    ok(worst < 1e-3, "parade: Blender's bones are where the library's joints are, within %.3f mm (%s); %.1f ms a body a frame"
       % (worst * 1000, where, (time.time() - t0) * 1000 / (frames * len(bodies))))
    ok(not moved, "parade: every body got somewhere" + (" (not: %s)" % ", ".join(moved) if moved else ""))
    camera((-17.0, -14.0, 9.0), (0.0, 5.0, 0.6), 30.0)
    save("parade", frames)


# ---------------------------------------------------------------- aim: all round, up and down
def scene_aim():
    frames = 14 * FPS
    fresh(frames)
    floor()
    b = L.Body(rig("soldier"))
    target = mesh_object("Target", *_ball(0.18), material("target", (0.9, 0.25, 0.1), 0.4))
    reach = math.radians(40)                    # the torso turns 57 degrees: past 40 the scene turns the feet
    errs, shots, off = [], [], 0.0
    for f in range(1, frames + 1):
        t = f / FPS
        S = b.S
        ang = 2 * math.pi * t / 7.0             # once round in 7 s, twice in all
        tp = [S.px + 8.0 * math.cos(ang), 1.4 + 2.6 * math.sin(2 * math.pi * t / 4.3), S.pz + 8.0 * math.sin(ang)]
        target.location = L.to_blender(tp)
        target.keyframe_insert("location", frame=f)
        want = math.atan2(tp[2] - S.pz, tp[0] - S.px)
        inp = {"armed": True, "aim": tp}
        if abs(wrap(want - S.h)) > reach:
            inp["heading"] = want
        if t > 7.0:                             # walk along +x whatever way he faces
            inp["speed"] = 1.4
            inp["dir"] = wrap(0.0 - S.h)
            inp.setdefault("heading", S.h)
        if t > 7.0 and errs[-1] < 3.0:          # the second time round he fires whenever he is on it
            inp["fire"] = True
        b.step(inp, 1 / FPS)
        fired = sum(1 for e in b.events if e.get("type") == "fire")
        b.events.clear()
        b.apply(f)
        bpy.context.view_layer.update()
        w = b.arm.pose.bones["Weapon"]
        if f == 1:                              # which way the barrel lies along its bone, from the library's muzzle
            g = b.pose["props"][0]
            barrel = (L.to_blender(g["muzzle"]) - L.to_blender(g["o"])).normalized()
            local = w.matrix.to_3x3().inverted() @ barrel
        d = (w.matrix.to_3x3() @ local).normalized()
        e = math.degrees(d.angle(Vector(target.location) - w.head))
        if fired:                               # where the barrel was when the round left: before the recoil
            shots += [errs[-1]] * fired
        errs.append(e)
        if f % 10 == 0:
            off = max(off, bones_off(b)[0])
    track, shots = sorted(errs[FPS:7 * FPS]), sorted(shots)
    ok(off < 1e-3, "aim: bones on the library's joints within %.3f mm" % (off * 1000))
    ok(track[int(len(track) * 0.9)] < 5.0 and track[-1] < 8.0, "aim: a target going all the way round at 51 degrees a second, up and down - the "
       "weapon's bone is within %.1f degrees of it half the time, %.1f for nine tenths, %.1f at worst (the scene turns his feet past 40 degrees)"
       % (track[len(track) // 2], track[int(len(track) * 0.9)], track[-1]))
    ok(len(shots) > 20 and shots[-1] < 5.0, "aim: walking one way and facing another he fires %d rounds; as each leaves the barrel is within %.1f "
       "degrees of the target (half of them), %.1f at worst; the recoil then throws it up to %.0f degrees off"
       % (len(shots), shots[len(shots) // 2] if shots else 0, shots[-1] if shots else 0, max(errs[7 * FPS:])))
    camera((6.5, -9.0, 3.2), (-0.5, -4.0, 1.3), 32.0)
    save("aim", 10 * FPS)
    return errs


def _ball(r, seg=12, rings=6):
    v, f = A._capsule((0.0, 0.0, 0.0), None, r)
    return v, f


# ---------------------------------------------------------------- ground: a mesh of hills is the library's ground
def hills(nx=170, nz=130, x0=-6.0, x1=56.0, z0=-22.0, z1=22.0):
    def h(x, z):
        return 0.30 * math.sin(0.40 * x) * math.cos(0.35 * z) + 0.10 * math.sin(0.9 * x + 0.6 * z) + 0.03 * x
    verts, faces = [], []
    for i in range(nx + 1):
        for j in range(nz + 1):
            x, z = x0 + (x1 - x0) * i / nx, z0 + (z1 - z0) * j / nz
            verts.append(tuple(L.to_blender([x, h(x, z), z])))
    for i in range(nx):
        for j in range(nz):
            a = i * (nz + 1) + j
            faces.append((a, a + nz + 1, a + nz + 2, a + 1))
    return mesh_object("Hills", verts, faces, material("hills", (0.42, 0.50, 0.36)), smooth=True)


def scene_ground():
    frames = 8 * FPS
    fresh(frames)
    land = hills()
    ground = L.ground_from(land)
    names = ["soldier", "hyena", "horse", "raptor", "spider", "scorpion", "mech", "snake"]
    bodies = []
    for i, n in enumerate(names):
        b = L.Body(rig(n), ground=ground, z=(i - 3.5) * 3.0)
        b.name = n
        b.last, b.slide, b.lo, b.hi, b.sink = {}, 0.0, 9.0, -9.0, 0.0
        bodies.append(b)
    off = 0.0
    for f in range(1, frames + 1):
        for b in bodies:
            v = b.ch["vmax"]
            b.step({"speed": (0.35 if f < 5 * FPS else 0.7) * v if f > 10 else 0.0, "steer": 0.25 * math.sin(f / 40.0)}, 1 / FPS)
            b.apply(f)
            for i, lg in enumerate(b.pose.get("legs") or ()):
                p = lg["ball"]
                if lg["planted"]:
                    if i in b.last:
                        # (the ball stands still, and once the foot rolls over them, the toes)
                        b.slide = max(b.slide, min(math.hypot(u[0] - q[0], u[2] - q[2]) for u, q in zip((p, lg.get("toe") or p), b.last[i])))
                    up = p[1] - ground(p[0], p[2])
                    b.lo, b.hi = min(b.lo, up), max(b.hi, up)
                    b.last[i] = (p, lg.get("toe") or p)
                else:
                    b.last.pop(i, None)
            if f % 5 == 0:                      # no solid part under the mesh (its axis: the skin may touch)
                for a, c, r, _ in b.capsules():
                    for p in ((a,) if c is None else (a, c)):
                        g = ground(-p.y, -p.x)
                        b.sink = max(b.sink, g - p.z)
        if f % 10 == 0:
            bpy.context.scene.frame_set(f)
            off = max(off, max(bones_off(b)[0] for b in bodies))
    ok(off < 1e-3, "ground: bones on the library's joints within %.3f mm, on a mesh" % (off * 1000))
    for b in bodies:
        legs = len(b.pose.get("legs") or ())
        ok(b.S.px > 0.3 * b.ch["vmax"] * frames / FPS, "ground: %s crossed %.1f m of hills" % (b.name, b.S.px))
        if legs:
            ok(b.slide < 0.003 and b.lo > -0.01 and b.hi < 0.065 * b.ch["rootHeight"], "ground: %s - a planted foot does not slide (%.1f mm a frame "
               "at most) nor sink (%.0f mm); its ball is up to %.0f mm above the mesh as the foot rolls flat"
               % (b.name, b.slide * 1000, max(-b.lo, 0) * 1000, b.hi * 1000))
        ok(b.sink < 0.04, "ground: %s - the axis of its deepest part is %.0f mm under the mesh" % (b.name, max(b.sink, 0) * 1000))
    camera((-13.0, -21.0, 6.0), (0.0, -11.0, 1.2), 30.0)
    save("ground", 5 * FPS)


# ---------------------------------------------------------------- cloth: a cape, Blender's cloth, the body as collider
def cape_for(arm, body, nx=14, ny=26):
    bones = arm.data.bones
    sl, sr = bones["UpperArm_L"].head_local, bones["UpperArm_R"].head_local
    top, half = min(sl.z, sr.z) + 0.02, abs(sl.x - sr.x) / 2 * 0.95
    caps = body.capsules()

    def build(back):
        vs = []
        for j in range(ny + 1):
            v = j / ny
            for i in range(nx + 1):
                u = i / nx * 2 - 1
                vs.append((u * half * (1 + 0.35 * v), back + 0.16 * v + 0.03 * (1 - u * u), top - (top - 0.42) * v))
        return vs

    back = 0.08
    while back < 0.4 and inside(build(back), caps)[0] > -0.03:      # start 3 cm clear of every solid part
        back += 0.01
    verts = build(back)
    faces = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    cape = mesh_object("Cape", verts, faces, material("cape", (0.55, 0.08, 0.10), 0.8), smooth=True)
    cape.vertex_groups.new(name="Spine").add(list(range(len(verts))), 1.0, "REPLACE")
    cape.vertex_groups.new(name="pin").add(list(range(nx + 1)), 1.0, "REPLACE")
    cape.modifiers.new("Armature", "ARMATURE").object = arm
    return cape


def inside(points, caps):
    """How deep the deepest point is inside any capsule (m; negative: that far outside), and in which."""
    worst, where = -1e9, None
    for p in points:
        p = Vector(p)
        for a, b, r, name in caps:
            if b is None:
                d = (p - a).length
            else:
                c, t = intersect_point_line(p, a, b)
                d = (p - (a if t <= 0 else b if t >= 1 else c)).length
            if r - d > worst:
                worst, where = r - d, name
    return worst, where


def run_cloth(collide, frames):
    fresh(frames)
    floor()
    arm = rig("person")
    b = L.Body(arm)
    b.step({}, 1 / FPS)
    b.apply(1)
    bpy.context.view_layer.update()
    cape = cape_for(arm, b)
    mod = cape.modifiers.new("Cloth", "CLOTH")
    s = mod.settings
    s.quality, s.mass, s.vertex_group_mass = 12, 0.25, "pin"
    s.tension_stiffness = s.compression_stiffness = 20.0
    s.shear_stiffness, s.bending_stiffness, s.air_damping = 5.0, 0.4, 2.0
    c = mod.collision_settings
    c.use_collision, c.collision_quality, c.distance_min, c.use_self_collision = collide, 5, 0.012, False
    mod.point_cache.frame_start, mod.point_cache.frame_end = 1, frames
    if collide:
        L.add_collision(arm)
    sc = bpy.context.scene
    deep, deepest, where, n = [], -1.0, "", 0
    for f in range(1, frames + 1):
        t = f / FPS
        inp = {"speed": 0.0 if t < 1 else 1.4 if t < 3 else 4.2 if t < 5.5 else 0.0}
        if 3.6 < t < 5.0:
            inp["steer"] = 0.7
        b.step(inp, 1 / FPS)
        b.apply(f)
        sc.frame_set(f)
        ev = cape.evaluated_get(bpy.context.evaluated_depsgraph_get())
        me = ev.to_mesh()
        pts = [cape.matrix_world @ v.co for v in me.vertices]
        ev.to_mesh_clear()
        d, w = inside(pts, b.capsules())
        deep.append(d)
        if d > deepest:
            deepest, where = d, "%s at %.1f s" % (w, t)
    return deep, deepest, where, cape, b


def scene_cloth():
    frames = int(6.5 * FPS)
    free, free_deep, free_where, _, _ = run_cloth(False, frames)
    if RENDER:
        camera((3.2, 2.6, 1.5), (0.0, 0.0, 0.0), 50.0)
    held, deep, where, cape, b = run_cloth(True, frames)
    moving = [d for d in held[FPS:]]
    ok(free_deep > 0.03, "cloth: with no collision the cape goes %.0f mm into the body (%s) - the control" % (free_deep * 1000, free_where))
    ok(deep < 0.5 * free_deep and deep < 0.03, "cloth: with the body as Blender's collision body it goes in %.0f mm at most (%s), standing, walking, "
       "running and turning" % (max(deep, 0) * 1000, where))
    inside_frames = sum(1 for d in moving if d > 0.005)
    ok(inside_frames < 0.1 * len(moving), "cloth: it is more than 5 mm inside on %d of %d frames" % (inside_frames, len(moving)))
    at = L.to_blender([b.S.px, 1.0, b.S.pz])
    look = at + Vector((3.4, 2.8, 0.5))
    camera(tuple(look), tuple(at), 50.0)
    save("cloth", frames)


def library():
    from clio_motion import native
    if native.load() is None:
        print("      the C library is not here: " + native.status(), flush=True)
        return False
    return True


def scene_falls():
    if not library():
        return
    frames = int(10 * FPS)
    fresh(frames)
    floor()
    n, who = 8, []
    for i in range(n):
        arm = rig("person" if i % 2 == 0 else "soldier")
        who.append(L.Fast(arm, up=0.5, seed=i + 1, x=0.0, z=3.5 * (i - 3.5)))
    log = mesh_object("Log", [(sx * 0.8, sy * 0.1, sz * 0.1) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)],
                      [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)], material("log", (0.30, 0.20, 0.12)))
    log.location, log.rotation_euler = (-18.0, -3.0, 0.1), (0.0, 0.0, 0.15)
    bpy.context.view_layer.update()
    arm = rig("person")
    trip = L.Fast(arm, up=0.5, seed=21, x=0.0, z=18.0)
    trip.things([log])
    arm = rig("person")
    slip = L.Fast(arm, up=0.5, seed=22, x=0.0, z=-18.0)
    slip.slippery([((18.0, -3.0, 0.0), 1.1, 0.05)])
    pushes = [Vector((300 * math.sin(math.tau * i / n), -300 * math.cos(math.tau * i / n), 0.0)) for i in range(n)]
    start, went, worst, where, deep, part, seen = [], 0, 0.0, "", 0.0, "", set()
    for f in range(1, frames + 1):
        for i, b in enumerate(who + [trip, slip]):
            if f == 30 and i < n:
                start.append(L.to_blender([b.body.x, 0.0, b.body.z]))
                seen.add(b.knock(pushes[i]))
            b.step({"speed": 0.0 if i < n else 3.0 if b is trip else 1.8, "armed": i % 2 == 1}, 1 / FPS)
            b.apply(f)
            if f == 85 and i < n and (L.to_blender([b.body.x, 0.0, b.body.z]) - start[i]).dot(pushes[i]) > 0:
                went += 1
            if f % 10 == 0:
                d, j = bones_off(b)
                if d > worst:
                    worst, where = d, j
                for a, e, _r, j in b.capsules():
                    for p in (a, e or a):
                        if -p.z > deep:
                            deep, part = -p.z, j
    ok(worst < 1e-3, "falls: Blender's bones are where the library's joints are, within %.3f mm (%s), lying down too" % (worst * 1000, where))
    ok(seen == {"falls"} and went == n, "falls: %d of %d go down the way they were pushed" % (went, n))
    ok(deep < 0.02, "falls: the axis of the deepest part is %.0f mm under the ground (%s)" % (deep * 1000, part))
    ok(any(e["type"] == "trip" for e in trip.events) and any(e["type"] == "slip" for e in slip.events), "falls: one trips over the log he does not see, one slips on the ice")
    ok(all(b.body.mode == "ground" for b in who), "falls: all are on their feet again")
    camera((10.0, -14.0, 5.0), (0.0, 0.0, 0.6), 35.0)
    save("falls", 75)


def scene_flight():
    if not library():
        return
    frames = int(9 * FPS)
    fresh(frames)
    floor()
    arm = rig("person")
    b = L.Fast(arm, seed=5)
    b.wear("feathers")
    top = worst = off = 0.0
    for f in range(1, frames + 1):
        if f == 30:
            b.take_off()
        if f == 190:
            b.land()
        b.step({"speed": 1.2 if f < 30 or f > 190 else 5.0, "steer": 0.8 if 90 < f < 190 else 0.0, "height": 2.2}, 1 / FPS)
        b.apply(f)
        top = max(top, b.body.height)
        if f % 15 == 0:
            worst = max(worst, bones_off(b)[0])
            now = b.body.wings((0, 0, -1, -1, 0, 0, 0, 1, 0, 0, 0, 0))
            bpy.context.scene.frame_set(f)
            me = b._shown[1].evaluated_get(bpy.context.evaluated_depsgraph_get()).data
            off = max(off, max((me.vertices[k].co - Vector(now["p"][1][3 * k: 3 * k + 3])).length for k in range(0, len(me.vertices), 9)))
    ok(top > 2.0 and worst < 1e-3, "flight: he is %.1f m up; Blender's bones are within %.3f mm of the library's joints" % (top, worst * 1000))
    ok(off < 1e-3, "flight: played from its keys, the wing is within %.3f mm of where the library had it" % (off * 1000))
    ok(b.body.mode == "ground", "flight: and he walks on")
    at = L.to_blender([b.body.x, 1.0, b.body.z])
    camera((9.0, -20.0, 3.0), (0.0, -9.0, 2.2), 35.0)
    save("flight", 110)


SCENES = {"parade": scene_parade, "aim": scene_aim, "ground": scene_ground, "cloth": scene_cloth, "falls": scene_falls, "flight": scene_flight}
print("Blender %s, CLIo Motion %s; scenes go to %s" % (bpy.app.version_string, cm.__version__, OUT), flush=True)
for name in ONLY:
    if name not in SCENES:
        print("no scene '%s' (there are: %s)" % (name, ", ".join(SCENES)))
        failed += 1
        continue
    SCENES[name]()
print("scenes: all passed" if not failed else "scenes: FAILED %d" % failed)
sys.exit(1 if failed else 0)
