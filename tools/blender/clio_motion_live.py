# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
"""CLIo Motion, live in Blender: the library steps a body and an armature built on templates/3d follows it,
frame by frame, with the ground and the target taken from the scene.

    import clio_motion_live as live
    body = live.Body(armature, ground=live.ground_from(terrain_object))
    for frame in range(1, 241):
        body.step({"speed": 1.4, "armed": True, "aim": live.from_blender(target.matrix_world.translation)}, 1 / 30)
        body.apply(frame)                      # poses the bones and keys them on that frame

Needs the Python package (python/clio_motion: no other package) where Blender's Python finds it; from a copy of
the repository it is found by itself.  The armature must stand at the world's origin, unturned and unscaled.
Axes: the library has x forward, y up, z to the right; a rig in Blender faces -Y with Z up.

What is here:
    package()                  the clio_motion package
    to_blender(p), from_blender(v)
    ground_from(object)        ground(x, z) for the library from a mesh: its surface under a point
    Body(armature, ...)        .step(inputs, dt, substeps)  .apply(frame)  .place(x, z, heading)  .capsules()
    add_collision(armature)    the stand-in model as a collision body for Blender's cloth
"""
import json
import os
import sys

import bpy
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
RIG_KEY = "clio_rig"                                    # as in clio_motion_blender.py
GLTF = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))     # glTF axes (+Y up) to Blender's (+Z up)
GLTF_INV = GLTF.inverted()


def package():
    """The clio_motion package: Blender's own if it has one, or the repository's copy beside this file."""
    try:
        import clio_motion
    except ImportError:
        sys.path.insert(0, os.path.join(ROOT, "python"))
        import clio_motion
    return clio_motion


def to_blender(p):
    """A point of the library's world in Blender's."""
    return Vector((-p[2], -p[0], p[1]))


def from_blender(v):
    """A point of Blender's world in the library's."""
    return [-v[1], v[2], -v[0]]


def ground_from(obj, floor=None):
    """ground(x, z) for the library from a mesh object: the height of its surface under that point.  Beyond the
    mesh the ground is at `floor` (left out: the mesh's lowest point)."""
    dg = bpy.context.evaluated_depsgraph_get()
    ev = obj.evaluated_get(dg)
    me = ev.to_mesh()
    mw = obj.matrix_world
    verts = [mw @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    ev.to_mesh_clear()
    tree = BVHTree.FromPolygons(verts, polys)
    top = max(v.z for v in verts) + 1.0
    low = min(v.z for v in verts) if floor is None else floor
    down = Vector((0.0, 0.0, -1.0))

    def ground(x, z=0.0):
        hit = tree.ray_cast(Vector((-z, -x, top)), down)
        return hit[0].z if hit[0] is not None else low

    return ground


class Body:
    """One body of the library and the armature that shows it."""

    def __init__(self, arm, character=None, ground=None, water=None, style=None, x=0.0, z=0.0, heading=0.0):
        cm = self.cm = package()
        self.arm = arm
        rig = json.loads(arm[RIG_KEY]) if arm.get(RIG_KEY) else {}
        name = character or rig.get("id")
        if name not in cm.characters():
            raise ValueError("No character '%s' in CLIo Motion (the armature has no rig file with it: import it "
                             "with the add-on, or name the character)." % name)
        self.ch = cm.characters()[name]
        self.kit = rig.get("kit")
        self.ground = ground or (lambda x, z=0.0: 0.0)
        self.water = water
        self.style = dict(style or cm.STYLE)
        self.S = cm.create_state(self.ch, self.ground)
        if x or z or heading:
            cm.place(self.S, self.ch, self.ground, x, z, heading)
        self.pose = self.sk = None
        self.events = []
        self.time = 0.0
        self._rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}
        self._quat = {}

    def place(self, x, z=0.0, heading=0.0):
        self.cm.place(self.S, self.ch, self.ground, x, z, heading)

    def step(self, inputs=None, dt=1 / 30, substeps=2):
        """Move the body on by dt seconds (in `substeps` steps of the library).  Returns the pose."""
        inp = dict(inputs or {})
        if self.kit and "kit" not in inp and self.ch["mount"]["type"] == "held" and not self.ch["mount"].get("civil"):
            inp["kit"] = self.kit
        once = ("jump", "fire", "reload", "throw", "die", "hit", "bite", "pinch", "sting", "grab", "punch", "swing",
                "take", "place", "pickup", "putdown", "ink", "dart")
        for i in range(substeps):
            self.pose = self.cm.step(self.S, self.ch, inp, self.style, self.ground, dt / substeps, None, self.water)
            self.events += list(self.S.events)
            self.S.events.clear()
            if i == 0:                                  # what is asked for once is not asked again in the same frame
                inp = {k: v for k, v in inp.items() if k not in once or k == "fire"}
        self.time += dt
        return self.pose

    def skeleton(self):
        self.sk = self.cm.rig.skeleton(self.ch, self.pose, self.sk)
        return self.sk

    def apply(self, frame=None):
        """Put the armature's bones where the pose has the joints; with a frame, key them there."""
        cm, sk = self.cm, self.skeleton()
        bones = self.arm.pose.bones
        world = {}
        for j, jt in enumerate(sk["rig"]["joints"]):
            if jt["name"] not in self._rest:
                raise ValueError("The armature has no bone '%s': it is not built on the rig '%s' (%s)." %
                                 (jt["name"], sk["rig"]["name"], "templates/3d"))
            m = cm.rig.joint_move(sk, j)
            move = Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)])
            world[jt["name"]] = GLTF @ move @ GLTF_INV @ self._rest[jt["name"]]
        for name, w in world.items():
            pb, rest = bones[name], self._rest[name]
            par = pb.parent
            if par is not None and par.name in world:
                basis = (self._rest[par.name].inverted() @ rest).inverted() @ (world[par.name].inverted() @ w)
            else:
                basis = rest.inverted() @ w
            pb.matrix_basis = basis
            if pb.rotation_mode == "QUATERNION":
                q, last = pb.rotation_quaternion, self._quat.get(name)
                if last is not None and q.dot(last) < 0:
                    pb.rotation_quaternion = -q
                self._quat[name] = pb.rotation_quaternion.copy()
            if frame is not None:
                pb.keyframe_insert("location", frame=frame)
                pb.keyframe_insert("rotation_quaternion" if pb.rotation_mode == "QUATERNION" else "rotation_euler", frame=frame)
        return sk

    def capsules(self):
        """The body's solid parts as they are now, in Blender's world: [(a, b or None, r, joint name)]."""
        sk = self.sk or self.skeleton()
        return [(to_blender(q["a"]), to_blender(q["b"]) if q.get("b") else None, q["r"], q.get("joint"))
                for q in self.cm.rig.parts(sk)]

    def joint(self, name):
        """Where the library has a joint now, in Blender's world."""
        sk = self.sk or self.skeleton()
        for jt, f in zip(sk["rig"]["joints"], sk["frames"]):
            if jt["name"] == name:
                return to_blender(f["o"])
        raise KeyError(name)


def model_of(arm):
    """The meshes the armature deforms."""
    return [o for o in arm.children if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]


def add_collision(arm, thickness=0.02):
    """Make the armature's model a collision body for Blender's cloth and soft bodies."""
    done = []
    for o in model_of(arm):
        mod = next((m for m in o.modifiers if m.type == "COLLISION"), None) or o.modifiers.new("Collision", "COLLISION")
        o.collision.thickness_outer = thickness
        o.collision.thickness_inner = 0.2
        o.collision.cloth_friction = 5.0
        done.append(o)
    return done
