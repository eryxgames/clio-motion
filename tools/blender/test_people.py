# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""People made elsewhere, in Blender: a .glb with its own skeleton is brought in and moved by the library.

    node tools/gaitbake.js --figure --out DIR                     the library's own detailed person, to have one to try
    python tools/blender/test_people.py DIR/figure.glb [more.glb ...] [--out DIR] [--render]

Each model is imported as Blender does it, one of them turned, moved and made half as large again, walked and run over a
mesh of hills for four seconds and keyed.  Measured in Blender, from the armature's own bones and the skinned mesh:
how far the ankles are from where the motion has them, how far a foot on the ground slides, how deep anything goes into
the ground.  Exit code 1 if one of them is out of bounds."""
import importlib.util
import math
import os
import sys
import tempfile

import bpy
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("clio_motion_live", os.path.join(HERE, "clio_motion_live.py"))
L = importlib.util.module_from_spec(spec)
spec.loader.exec_module(L)
argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
OUT = argv[argv.index("--out") + 1] if "--out" in argv else tempfile.mkdtemp(prefix="clio_people_")
FILES = [a for i, a in enumerate(argv) if a.lower().endswith(".glb")]
FPS, bad = 30, 0
os.makedirs(OUT, exist_ok=True)


def ok(c, text):
    global bad
    bad += not c
    print(("ok    " if c else "FAIL  ") + text, flush=True)


def hills(x, y):
    return 0.18 * math.sin(0.9 * x) + 0.14 * math.sin(0.8 * y + 1) + 0.05 * math.sin(2.1 * x + 1.3 * y)


def terrain(cell=0.2, n=140):
    v = [((i - n / 2) * cell, (j - n / 2) * cell, hills((i - n / 2) * cell, (j - n / 2) * cell)) for j in range(n + 1) for i in range(n + 1)]
    f = [(j * (n + 1) + i, j * (n + 1) + i + 1, (j + 1) * (n + 1) + i + 1, (j + 1) * (n + 1) + i) for j in range(n) for i in range(n)]
    me = bpy.data.meshes.new("Hills")
    me.from_pydata(v, [], f)
    ob = bpy.data.objects.new("Hills", me)
    bpy.context.collection.objects.link(ob)
    return ob


for num, path in enumerate(FILES):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    ground = terrain()
    bpy.ops.import_scene.gltf(filepath=path)
    arm = next(o for o in bpy.context.scene.objects if o.type == "ARMATURE")
    if arm.animation_data:
        arm.animation_data_clear()
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix()
    big = num % 2 == 0                                      # every other one turned, moved and made larger
    top = arm
    while top.parent:
        top = top.parent
    if big:
        top.matrix_world = Matrix.Translation((1.5, -2.0, 0.0)) @ Matrix.Rotation(0.8, 4, "Z") @ Matrix.Scale(1.5, 4) @ top.matrix_world
    bpy.context.view_layer.update()
    who = L.Person(arm, ground=ground, seed=7)
    f, k = who.fit, who.fit.scale
    name = os.path.basename(path)
    print("\n%s: %.2f m tall, bones found by their %s%s" % (name, f.height, "places" if f.by_shape else "names", "; not found: " + ", ".join(f.missing) if f.missing else ""))
    ankle = slide = deep = 0.0
    last, meshes = [None, None], L.model_of(arm)
    for frame in range(1, 4 * FPS + 1):
        pose = who.step({"speed": 1.4 if frame < 60 else 3.4, "steer": 0.3}, 1 / FPS, 2)
        who.apply(frame)
        bpy.context.view_layer.update()
        for n, leg in enumerate(f.bones["leg"]):
            want = who.frame @ Vector(pose["legs"][n]["ankle"])
            ankle = max(ankle, (arm.matrix_world @ arm.pose.bones[who.names[leg["foot"]]].head - want).length)
            sole = pose["legs"][n]
            if leg.get("toe") is None:
                continue
            ball = arm.matrix_world @ arm.pose.bones[who.names[leg["toe"]]].head
            flat = sole["planted"] and sole["heel"][1] - sole["ball"][1] < 0.02
            if flat and last[n] is not None:
                slide = max(slide, math.hypot(ball.x - last[n].x, ball.y - last[n].y))
            last[n] = ball.copy() if flat else None
        if frame % 10 == 0:
            dg = bpy.context.evaluated_depsgraph_get()
            for ob in meshes:
                me = ob.evaluated_get(dg).to_mesh()
                for i in range(0, len(me.vertices), 7):
                    p = ob.matrix_world @ me.vertices[i].co
                    deep = max(deep, hills(p.x, p.y) - p.z)
                ob.evaluated_get(dg).to_mesh_clear()
    bpy.context.scene.frame_end = 4 * FPS
    ok(ankle < 0.004 * k, "%s: the ankles are within %.1f mm of where the motion has them" % (name, 1000 * ankle))
    ok(slide < 0.012 * k, "%s: a foot on the ground moves by at most %.1f mm from one frame to the next" % (name, 1000 * slide))
    ok(deep < 0.06 * k, "%s: nothing goes deeper than %.0f mm into the hills" % (name, 1000 * deep))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, os.path.splitext(name)[0] + ".blend"))
print("\n%d FAILED" % bad if bad else "\npeople: all passed; the scenes are in " + OUT)
sys.exit(1 if bad else 0)
