# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""Demo shots for Blender: short scenes that show what the library does, with a moving camera, ready to render.

    python tools/blender/demo.py --out DIR                     builds the shots as .blend files (motion keyed)
        --shots chase,aim,cape,parade                          some of them
        --render [--engine workbench|eevee|cycles]             also renders them: PNG frames, and .mp4 if ffmpeg is found
        --size 1080x1920  --fps 30  --seconds 6  --samples 24  the picture (upright by default: for a phone)
    blender --background --python tools/blender/demo.py -- --out DIR --render --engine eevee

chase    a horse, a hyena and a raptor run at the camera over hills: every foot finds the ground
aim      three soldiers walk on while their weapons follow a dragon circling overhead, and fire when they are on it
cape     a runner in a cape: the library moves the body, Blender's cloth does the cape against it
parade   nineteen bodies of every kind walk towards the camera in a column, with a wasp and a dragon over them

The .blend files play with nothing installed.  Open one and render it with whatever you like: Eevee on a graphics
card does a shot in a minute or two; here, with none, the workbench renderer is the quick one."""
import importlib.util
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time

import bpy
from mathutils import Vector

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


OUT = opt("--out") or tempfile.mkdtemp(prefix="clio_demo_")
SHOTS = (opt("--shots") or "chase,aim,cape,parade").split(",")
RENDER = "--render" in argv
ENGINE = (opt("--engine") or "workbench").lower()
W, H = [int(v) for v in (opt("--size") or "1080x1920").lower().split("x")]
FPS = int(opt("--fps") or 30)
SECONDS = float(opt("--seconds") or 6)
SAMPLES = int(opt("--samples") or 24)
FRAMES = int(round(SECONDS * FPS))
os.makedirs(OUT, exist_ok=True)


def wrap(a):
    return (a + math.pi) % (2 * math.pi) - math.pi


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- a stage
def fresh(sky=(0.50, 0.66, 0.90), sun_at=(52, 0, 40), sun_colour=(1.0, 0.93, 0.82)):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.fps = FPS
    sc.frame_start, sc.frame_end = 1, FRAMES
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = W, H, 100
    world = bpy.data.worlds.new("World")
    world.color = sky                                           # what the workbench renderer shows behind
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs[0].default_value = (sky[0], sky[1], sky[2], 1.0)
        bg.inputs[1].default_value = 0.55
    sc.world = world
    sun = bpy.data.objects.new("Sun", bpy.data.lights.new("Sun", "SUN"))
    sc.collection.objects.link(sun)
    sun.data.energy, sun.data.angle, sun.data.color = 4.0, 0.03, sun_colour
    sun.rotation_euler = tuple(math.radians(a) for a in sun_at)
    try:
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sh = sc.display.shading                                      # the workbench renderer's look
    sh.light, sh.color_type = "STUDIO", "MATERIAL"
    sh.show_shadows, sh.shadow_intensity = True, 0.35
    sh.show_cavity, sh.cavity_type = True, "BOTH"
    sh.show_object_outline = True
    sh.object_outline_color = (0.05, 0.05, 0.06)
    sc.display.light_direction = (0.35, 0.45, 0.82)
    sc.display.render_aa = "8"
    cam = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    sc.collection.objects.link(cam)
    cam.rotation_mode = "QUATERNION"
    sc.camera = cam
    return sc, cam


def material(name, rgb, rough=0.85):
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
    for p in me.polygons:
        p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if mat:
        me.materials.append(mat)
    return ob


def ground_only(ob):
    """The ground takes shadows and casts none (the workbench renderer would draw its own edge as one)."""
    ob.display.show_shadows = False
    return ob


def floor(rgb=(0.36, 0.40, 0.33), size=400.0):
    s = size / 2
    return ground_only(mesh_object("Floor", [(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [(0, 1, 2, 3)], material("floor", rgb)))


def hill(x, z):
    return 0.42 * math.sin(0.21 * x + 0.4) * math.cos(0.19 * z) + 0.16 * math.sin(0.52 * x + 0.33 * z) + 0.05 * math.sin(1.3 * x - 0.9 * z)


def hills(x0=-30.0, x1=130.0, z0=-40.0, z1=40.0, cell=0.5):
    nx, nz = int((x1 - x0) / cell), int((z1 - z0) / cell)
    verts, faces = [], []
    for i in range(nx + 1):
        for j in range(nz + 1):
            x, z = x0 + cell * i, z0 + cell * j
            verts.append(tuple(L.to_blender([x, hill(x, z), z])))
    for i in range(nx):
        for j in range(nz):
            a = i * (nz + 1) + j
            faces.append((a, a + nz + 1, a + nz + 2, a + 1))
    return ground_only(mesh_object("Hills", verts, faces, material("hills", (0.30, 0.42, 0.24)), smooth=True))


def rig(name):
    text = open(T + name + ".rig.json", encoding="utf-8").read()
    return A.build_rig(bpy.context, A.load_rig(text), text)


class Shot:
    """A camera that is told each frame where to be and what to look at, a little behind what it is told."""

    def __init__(self, cam, lens=40.0, lag=0.18):
        self.cam, self.eye, self.at, self.lag, self.q = cam, None, None, lag, None
        cam.data.lens = lens
        cam.data.clip_end = 600.0

    def frame(self, f, eye, at):
        eye, at = Vector(eye), Vector(at)
        k = 1.0 if self.eye is None else min(1.0, (1.0 / FPS) / self.lag)
        self.eye = eye if self.eye is None else self.eye.lerp(eye, k)
        self.at = at if self.at is None else self.at.lerp(at, k)
        q = (self.at - self.eye).to_track_quat("-Z", "Y")
        if self.q is not None and q.dot(self.q) < 0:
            q.negate()
        self.q = q.copy()
        self.cam.location, self.cam.rotation_quaternion = self.eye, q
        self.cam.keyframe_insert("location", frame=f)
        self.cam.keyframe_insert("rotation_quaternion", frame=f)


def lib(x, y, z):
    """A point given in the library's axes (x forward, y up, z to the right), in Blender's."""
    return L.to_blender([x, y, z])


# ---------------------------------------------------------------- the shots
def shot_chase():
    sc, cam = fresh()
    land = hills()
    ground = L.ground_from(land)
    names, lanes, v = ["horse", "hyena", "raptor"], [0.0, -2.7, 2.6], 9.0
    bodies = [L.Body(rig(n), ground=ground, z=z) for n, z in zip(names, lanes)]
    for _ in range(int(3.5 * FPS)):                              # up to speed before the shot opens
        for b in bodies:
            b.step({"speed": v}, 1 / FPS)
    view = Shot(cam, lens=38.0)
    for f in range(1, FRAMES + 1):
        u = (f - 1) / max(FRAMES - 1, 1)
        for b in bodies:
            b.step({"speed": v, "steer": 0.05 * math.sin(f / 37.0)}, 1 / FPS)
            b.apply(f)
        x = sum(b.S.px for b in bodies) / len(bodies)
        ahead, side, up = 11.5 - 2.5 * ease(u), 6.5 - 1.5 * ease(u), 1.6
        view.frame(f, lib(x + ahead, hill(x + ahead, side) + up, side), lib(x + 0.8, hill(x, 0.0) + 1.05, 0.0))
    return sc


def shot_aim():
    sc, cam = fresh(sky=(0.56, 0.62, 0.80), sun_at=(58, 0, -30))
    floor((0.40, 0.38, 0.33))
    names, lanes = ["gunner", "soldier", "commando"], [-2.3, 0.0, 2.3]
    squad = [L.Body(rig(n), z=z) for n, z in zip(names, lanes)]
    dragon = L.Body(rig("dragon"), x=16.0, z=-9.0)
    cm.enter_fly(dragon.S, dragon.ch)
    fly = {"speed": 7.0, "steer": 1.0, "height": 5.5}
    for _ in range(int(4 * FPS)):
        dragon.step(fly, 1 / FPS)
    view = Shot(cam, lens=30.0, lag=0.3)
    last = [99.0] * len(squad)
    for f in range(1, FRAMES + 1):
        u = (f - 1) / max(FRAMES - 1, 1)
        dragon.step(fly, 1 / FPS)
        dragon.apply(f)
        mark = dragon.pose.get("chest") or dragon.pose.get("root") or [dragon.S.px, 5.5, dragon.S.pz]
        for i, b in enumerate(squad):
            S = b.S
            want = math.atan2(mark[2] - S.pz, mark[0] - S.px)
            inp = {"armed": True, "aim": list(mark), "speed": 1.3, "fire": last[i] < 4.0}
            inp["heading"] = want if abs(wrap(want - S.h)) > math.radians(35) else S.h
            inp["dir"] = wrap(0.0 - S.h)                          # walk on along +x whatever way they face
            b.step(inp, 1 / FPS)
            b.events.clear()
            b.apply(f)
            try:                                                  # how far off the barrel is: fire when on it
                g = (b.pose.get("props") or [None])[0]
                d = Vector(g["muzzle"]) - Vector(g["o"])
                last[i] = math.degrees(d.angle(Vector(mark) - Vector(g["muzzle"])))
            except Exception:
                last[i] = 99.0
        x = sum(b.S.px for b in squad) / len(squad)
        eye = lib(x - 6.5 + 1.5 * ease(u), 1.25 + 0.5 * u, 4.6 - 1.6 * ease(u))
        at = lib(x + 0.35 * (mark[0] - x), 1.3 + 0.42 * (mark[1] - 1.3), 0.3 * mark[2])
        view.frame(f, eye, at)
    return sc


def cape_for(arm, body, colour=(0.62, 0.07, 0.10), nx=16, ny=30):
    from mathutils.geometry import intersect_point_line
    bones = arm.data.bones
    sl, sr = bones["UpperArm_L"].head_local, bones["UpperArm_R"].head_local
    top, half = min(sl.z, sr.z) + 0.02, abs(sl.x - sr.x) / 2 * 0.95
    caps = body.capsules()

    def clear(verts):                                            # how far the nearest point is outside any solid part
        best = 9.0
        for v in verts[::7]:
            p = Vector(v)
            for a, b, r, _ in caps:
                if b is None:
                    d = (p - a).length
                else:
                    c, t = intersect_point_line(p, a, b)
                    d = (p - (a if t <= 0 else b if t >= 1 else c)).length
                best = min(best, d - r)
        return best

    def build(back):
        vs = []
        for j in range(ny + 1):
            v = j / ny
            for i in range(nx + 1):
                u = i / nx * 2 - 1
                vs.append((u * half * (1 + 0.45 * v), back + 0.16 * v + 0.03 * (1 - u * u), top - (top - 0.38) * v))
        return vs

    back = 0.08
    while back < 0.4 and clear(build(back)) < 0.03:
        back += 0.01
    verts = build(back)
    faces = [(j * (nx + 1) + i, j * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i + 1, (j + 1) * (nx + 1) + i) for j in range(ny) for i in range(nx)]
    cape = mesh_object("Cape", verts, faces, material("cape", colour, 0.7), smooth=True)
    cape.vertex_groups.new(name="Spine").add(list(range(len(verts))), 1.0, "REPLACE")
    cape.vertex_groups.new(name="pin").add(list(range(nx + 1)), 1.0, "REPLACE")
    cape.modifiers.new("Armature", "ARMATURE").object = arm
    mod = cape.modifiers.new("Cloth", "CLOTH")
    s = mod.settings
    s.quality, s.mass, s.vertex_group_mass = 12, 0.25, "pin"
    s.tension_stiffness = s.compression_stiffness = 20.0
    s.shear_stiffness, s.bending_stiffness, s.air_damping = 5.0, 0.4, 2.0
    c = mod.collision_settings
    c.use_collision, c.collision_quality, c.distance_min, c.use_self_collision = True, 5, 0.012, False
    mod.point_cache.frame_start, mod.point_cache.frame_end = 1, FRAMES
    solid = cape.modifiers.new("Solidify", "SOLIDIFY")           # a little thickness, so that it has two sides to light
    solid.thickness = 0.008
    return cape


def shot_cape():
    sc, cam = fresh(sky=(0.62, 0.60, 0.74), sun_at=(60, 0, 150), sun_colour=(1.0, 0.86, 0.72))
    floor((0.34, 0.33, 0.36))
    arm = rig("woman")
    b = L.Body(arm)
    b.step({}, 1 / FPS)
    b.apply(1)
    bpy.context.view_layer.update()
    cape_for(arm, b)
    L.add_collision(arm)
    view = Shot(cam, lens=45.0, lag=0.25)
    for f in range(1, FRAMES + 1):
        t = f / FPS
        u = (f - 1) / max(FRAMES - 1, 1)
        inp = {"speed": 0.0 if t < 0.5 else 4.3}
        if 2.0 < t < 3.4:
            inp["steer"] = 0.65
        elif 3.4 <= t < 5.0:
            inp["steer"] = -0.65
        b.step(inp, 1 / FPS)
        b.apply(f)
        S = b.S
        fx, fz = math.cos(S.h), math.sin(S.h)
        ahead, side = 4.6 - 0.8 * ease(u), 2.4 - 3.4 * ease(u)
        view.frame(f, lib(S.px + fx * ahead - fz * side, 1.25, S.pz + fz * ahead + fx * side), lib(S.px + 0.3 * fx, 1.05, S.pz + 0.3 * fz))
    return sc


def shot_parade():
    sc, cam = fresh(sky=(0.52, 0.68, 0.88), sun_at=(50, 0, 20))
    floor((0.37, 0.41, 0.34))
    rows = [["blob", "snake", "scorpion"], ["octopus", "spider", "mantis"], ["hyena", "person", "woman"], ["scientist", "technician", "hazmat"],
            ["soldier", "gunner", "commando"], ["raptor", "quad", "horse"], ["mech"]]
    walkers = []
    for r, row in enumerate(rows):
        for c, n in enumerate(row):
            z = (c - (len(row) - 1) / 2) * (2.3 + 0.22 * r)
            walkers.append(L.Body(rig(n), x=-3.3 * r - (1.5 if r == 6 else 0.0), z=z))
    wasp = L.Body(rig("wasp"), x=-5.0, z=0.5)
    dragon = L.Body(rig("dragon"), x=-26.0, z=-8.0)
    for b in (wasp, dragon):
        cm.enter_fly(b.S, b.ch)
    for _ in range(int(3 * FPS)):
        for b in walkers:
            b.step({"speed": 1.0}, 1 / FPS)
        wasp.step({"speed": 1.0, "height": 2.6}, 1 / FPS)
        dragon.step({"speed": 6.0, "steer": 0.9, "height": 7.0}, 1 / FPS)
    view = Shot(cam, lens=30.0, lag=0.35)
    for f in range(1, FRAMES + 1):
        u = (f - 1) / max(FRAMES - 1, 1)
        for b in walkers:
            b.step({"speed": 1.0}, 1 / FPS)
            b.apply(f)
        wasp.step({"speed": 1.0, "height": 2.6 + 0.3 * math.sin(f / 20.0)}, 1 / FPS)
        wasp.apply(f)
        dragon.step({"speed": 6.0, "steer": 0.9, "height": 7.0}, 1 / FPS)
        dragon.apply(f)
        x = walkers[0].S.px
        view.frame(f, lib(x + 9.5 - 2.5 * ease(u), 7.0 - 5.2 * ease(u), 1.5 - 1.5 * ease(u)), lib(x - 8.0 + 4.0 * ease(u), 1.0 + 0.5 * ease(u), 0.0))
    return sc


# ---------------------------------------------------------------- render
def render(sc, name):
    if ENGINE.startswith("cyc"):
        sc.render.engine = "CYCLES"
        sc.cycles.samples, sc.cycles.device = SAMPLES, "CPU"
        try:
            sc.cycles.use_denoising = True
        except Exception:
            pass
    elif ENGINE.startswith("eev"):
        sc.render.engine = "BLENDER_EEVEE"
    else:
        sc.render.engine = "BLENDER_WORKBENCH"
    sc.render.image_settings.file_format = "PNG"
    frames = os.path.join(OUT, name)
    os.makedirs(frames, exist_ok=True)
    t0 = time.time()
    for f in range(1, FRAMES + 1):                               # in order: the cape is simulated as the frames go by
        sc.frame_set(f)
        sc.render.filepath = os.path.join(frames, "%04d.png" % f)
        bpy.ops.render.render(write_still=True)
    print("   %s: %d frames, %.1f s a frame (%s)" % (name, FRAMES, (time.time() - t0) / FRAMES, sc.render.engine), flush=True)
    ff = shutil.which("ffmpeg")
    if not ff:
        return None
    movie = os.path.join(OUT, name + ".mp4")
    subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", os.path.join(frames, "%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p",
                    "-crf", "18", "-movflags", "+faststart", movie], check=False)
    return movie if os.path.exists(movie) else None


MAKE = {"chase": shot_chase, "aim": shot_aim, "cape": shot_cape, "parade": shot_parade}
print("Blender %s, CLIo Motion %s: %s, %d x %d, %d frames at %d a second, to %s" % (bpy.app.version_string, cm.__version__, ", ".join(SHOTS), W, H, FRAMES, FPS, OUT), flush=True)
movies = []
for name in SHOTS:
    if name not in MAKE:
        print("no shot '%s' (there are: %s)" % (name, ", ".join(MAKE)))
        continue
    t0 = time.time()
    scene = MAKE[name]()
    if RENDER:
        m = render(scene, name)
        if m:
            movies.append(m)
    scene.frame_set(1)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, name + ".blend"))
    print("%s: %s.blend (%.0f s)" % (name, os.path.join(OUT, name), time.time() - t0), flush=True)
if len(movies) > 1:
    listing = os.path.join(OUT, "shots.txt")
    with open(listing, "w") as fh:
        fh.writelines("file '%s'\n" % m.replace("\\", "/") for m in movies)
    subprocess.run([shutil.which("ffmpeg"), "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", listing, "-c", "copy", os.path.join(OUT, "clio-motion-demo.mp4")], check=False)
    print("all: " + os.path.join(OUT, "clio-motion-demo.mp4"))
