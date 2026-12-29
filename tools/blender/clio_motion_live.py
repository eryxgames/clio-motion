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
    Fast(armature, ...)        the same stepped by the C library (built from c/): people who are knocked down, trip and slip,
                               get up again, and wear wings: .knock(push)  .things(objects)  .slippery(places)  .wear("feathers")
    Person(armature, ...)      the same for a person made elsewhere, on its own skeleton (Meshy, Mixamo, Rigify ...)
    add_collision(armature)    the stand-in model as a collision body for Blender's cloth
"""
import json
import math
import os
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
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

    def __init__(self, arm, character=None, ground=None, water=None, style=None, x=0.0, z=0.0, heading=0.0, manner=None, much=1.0, things=None):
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
        if things:                                      # {"rifle": {the numbers that differ}}: a gun of its own in the hands
            self.ch = dict(self.ch, things=dict(things))
        self.S = cm.create_state(self.ch, self.ground)
        cm.manner(self.S, manner, much)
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
        if self.kit and "kit" not in inp and self.ch["mount"]["type"] == "held" and (not self.ch["mount"].get("civil") or self.cm.KITS[self.kit].get("tool")):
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
        self._put([(jt["name"], cm.rig.joint_move(sk, j)) for j, jt in enumerate(sk["rig"]["joints"])], sk["rig"]["name"], frame)
        return sk

    def _put(self, moves, rig, frame):
        bones = self.arm.pose.bones
        world = {}
        for joint, m in moves:
            if joint not in self._rest:
                raise ValueError("The armature has no bone '%s': it is not built on the rig '%s' (%s)." % (joint, rig, "templates/3d"))
            move = Matrix([[m[c * 4 + r] for c in range(4)] for r in range(4)])
            world[joint] = GLTF @ move @ GLTF_INV @ self._rest[joint]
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


class Fast(Body):
    """A body of the C library (python/clio_motion/native.py says where it is looked for; c/README.md how it is built) and
    the armature that shows it.  Many times as fast, and the one that can fall:

        who = live.Fast(armature, ground=terrain_object, up=0.8)      # up: he gets up again after so many seconds
        who.things([log, crate])                                      # objects he may trip over; heed=1: he sees them all
        who.knock((0, -260, 0))                                       # newton-seconds, in Blender's world
        for frame in range(1, 301):
            who.step({"speed": 1.4}, 1 / 30)
            who.apply(frame)

    ground: a mesh object, or ground(x, z); it is read once, on a grid of `cell` metres over `area` (x0, z0, x1, z1 in the
    library's axes; left out: the object's own size, or 20 m about the origin).  manner, much, things: as Person's.  events: dictionaries with type, pos ..."""

    def __init__(self, arm, character=None, ground=None, area=None, cell=0.1, style=None, seed=0, heed=0.0, steady=1.0, up=None, x=0.0, z=0.0, heading=0.0,
                 manner=None, much=1.0, things=None):
        cm = self.cm = package()
        from clio_motion import native
        if native.load() is None:
            raise RuntimeError("CLIo Motion's C library is not in use: %s" % native.status())
        self.arm, self.time, self.events = arm, 0.0, []
        rig = json.loads(arm[RIG_KEY]) if arm.get(RIG_KEY) else {}
        name = character or rig.get("id")
        if name not in cm.characters():
            raise ValueError("No character '%s' in CLIo Motion (the armature has no rig file with it: import it with the add-on, or name the character)." % name)
        self.ch, self.kit, self.up = cm.characters()[name], rig.get("kit"), up
        self.body = native.Body(name, style)
        self.body.life((style or {}).get("life", 1.0 if self.ch.get("human") else 0.0), seed)
        if manner:
            self.body.manner(manner, much)
        for k, v in (things or {}).items():
            self.body.thing(k, **v)
        self.body.minds(heed, steady, up)
        if ground is not None:
            if not callable(ground):
                if area is None:
                    pts = [from_blender(ground.matrix_world @ Vector(c)) for c in ground.bound_box]
                    area = (min(p[0] for p in pts), min(p[2] for p in pts), max(p[0] for p in pts), max(p[2] for p in pts))
                ground = ground_from(ground)
            x0, z0, x1, z1 = area or (-20.0, -20.0, 20.0, 20.0)
            nx, nz = max(int(math.ceil((x1 - x0) / cell)) + 1, 2), max(int(math.ceil((z1 - z0) / cell)) + 1, 2)
            self.body.ground_grid(x0, z0, cell, nx, nz, [ground(x0 + i * cell, z0 + j * cell) for j in range(nz) for i in range(nx)])
            self.body.reset()
        if x or z or heading:
            self.body.place(x, z, heading)
        self._rest = {b.name: b.matrix_local.copy() for b in arm.data.bones}
        self._quat, self.sails, self._shown = {}, None, []

    def place(self, x, z=0.0, heading=0.0):
        self.body.place(x, z, heading)

    def step(self, inputs=None, dt=1 / 30, substeps=2):
        inp = dict(inputs or {})
        if self.kit and "kit" not in inp and self.ch["mount"]["type"] == "held" and (not self.ch["mount"].get("civil") or self.cm.KITS[self.kit].get("tool")):
            inp["kit"] = self.kit
        once = ("jump", "reload", "throw", "die", "hit", "punch", "swing", "take", "place", "pickup", "putdown")
        for i in range(substeps):
            self.body.step(dt / substeps, inp)
            self.events += self.body.happened()
            if i == 0:
                inp = {k: v for k, v in inp.items() if k not in once}
        self.time += dt

    def skeleton(self):
        """The joints' names and places now: {"rig": {"joints": [{"name"}]}, "frames": [{"o"}]}."""
        v = self.body.joints()
        return {"rig": {"name": self.body.rig(), "joints": [{"name": n} for n in self.body.joint_names()]}, "frames": [{"o": v[12 * j: 12 * j + 3]} for j in range(len(v) // 12)]}

    sk = property(skeleton)

    def apply(self, frame=None):
        """Put the bones where the joints are, and the wings where they are; with a frame, key them there."""
        v = self.body.moves()
        self._put([(n, v[16 * j: 16 * j + 16]) for j, n in enumerate(self.body.joint_names())], self.body.rig(), frame)
        if self.sails is not None:
            self._sail(frame)

    def capsules(self):
        v = self.body.moves()
        names = self.body.joint_names()

        def at(j, p):
            m = v[16 * j: 16 * j + 16]
            return Vector((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], -(m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]), m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]))
        return [(at(j, a), at(j, b) if list(a) != list(b) else None, r, names[j]) for j, a, b, r, _color in self.body.capsules()]

    # people: falls, what lies about, wings
    def knock(self, push, at="chest", **more):
        """A push in newton-seconds, a vector of Blender's world; more: as native.Body.knock (up, out, way ...)."""
        more.setdefault("up", self.up)
        return self.body.knock(from_blender(push), at, **more)

    def things(self, objects):
        """Objects that lie about: each by its bounding box, turned as it is about the upright axis."""
        out = []
        for ob in objects:
            c = [Vector(p) for p in ob.bound_box]
            at = from_blender(ob.matrix_world @ (sum(c, Vector()) / 8))
            out.append((at[0], at[2], ob.dimensions.y, ob.dimensions.z, ob.dimensions.x, -ob.matrix_world.to_euler().z))
        self.body.things(out)

    def slippery(self, places):
        """Places where the floor holds less: (point of Blender's world, radius, hold: 0.25 wet tiles, 0.12 oil, 0.05 ice)."""
        self.body.slippery([(-p[1], -p[0], r, hold) for p, r, hold in places])

    def wear(self, kind="feathers", span=0.0):
        """Wings: "bat", "dragon" or "feathers"; None takes them off.  They are two meshes with the colours of their corners
        ("Col"), laid anew by every apply (as a shape key on that frame, if one is given: they play with nothing installed).
        Then .take_off() and .land(), and in the air speed, steer and height among the inputs."""
        self.body.wear(kind, span)
        for ob in self._shown:
            bpy.data.objects.remove(ob, do_unlink=True)
        self._shown, self.sails = [], {} if kind else None

    def take_off(self):
        return self.body.call("take_off") == 1

    def land(self):
        return self.body.call("land") == 1

    def _sail(self, frame):
        now = self.body.wings((0, 0, -1, -1, 0, 0, 0, 1, 0, 0, 0, 0))           # the library's axes to Blender's
        if now is None:
            return
        n = len(now["color"]) // 3
        if not self._shown:
            mat = bpy.data.materials.new("Wing")
            mat.use_nodes = True
            nodes, links = mat.node_tree.nodes, mat.node_tree.links
            col, skin = nodes.new("ShaderNodeVertexColor"), nodes.get("Principled BSDF")
            col.layer_name = "Col"
            if skin:
                links.new(col.outputs["Color"], skin.inputs["Base Color"])
                skin.inputs["Roughness"].default_value = 0.7
            faces = [tuple(now["index"][i: i + 3]) for i in range(0, len(now["index"]), 3)]
            for side in (0, 1):
                me = bpy.data.meshes.new("Wing_R" if side == 0 else "Wing_L")
                p = now["p"][side]
                me.from_pydata([tuple(p[3 * i: 3 * i + 3]) for i in range(n)], [], faces)
                a = me.color_attributes.new("Col", "FLOAT_COLOR", "POINT")
                a.data.foreach_set("color", [x for i in range(n) for x in (*now["color"][3 * i: 3 * i + 3], 1.0)])
                me.polygons.foreach_set("use_smooth", [True] * len(faces))
                me.materials.append(mat)
                ob = bpy.data.objects.new(me.name, me)
                (self.arm.users_collection[0] if self.arm.users_collection else bpy.context.collection).objects.link(ob)
                self._shown.append(ob)
        for side, ob in enumerate(self._shown):
            ob.data.vertices.foreach_set("co", now["p"][side])
            ob.data.update()
            if frame is None:
                continue
            if ob.data.shape_keys is None:
                ob.shape_key_add(name="as made", from_mix=False)
            key = ob.shape_key_add(name="frame %d" % frame, from_mix=False)
            key.data.foreach_set("co", now["p"][side])
            for f, v in ((frame - 1, 0.0), (frame, 1.0), (frame + 1, 0.0)):
                key.value = v
                key.keyframe_insert("value", frame=f)


class Person(Body):
    """A model of a person made elsewhere, with its own skeleton (Meshy, Mixamo, Ready Player Me, VRoid, Unreal, Rigify's
    deform bones ...), as it stands in the scene: anywhere, any size.  Its bones are read and measured, a character is made
    with those lengths (python/clio_motion/model.py), and the bones follow it.

        who = live.Person(armature, ground=terrain_object, seed=7)
        for frame in range(1, 241):
            who.step({"speed": 1.4}, 1 / 30)          # metres a second in the scene
            who.apply(frame)

    seed: whose ways of moving these are (0: the average person's).  style: as for Body; style["life"], style["weight"] (how
    much of what is carried is felt) and style["ease"] (the breaks taken out of the movement) are 1 if left out.
    manner: "man", "woman", "trained man", "trained woman"; much: how much of it.  things: numbers of guns and cases of its own.
    base: "person", or "soldier" for one who stands like a soldier.  roles: see model.fit."""

    def __init__(self, arm, ground=None, style=None, seed=0, base="person", kit="hands", roles=None, manner=None, much=1.0, things=None):
        cm = self.cm = package()
        from clio_motion import model
        self.arm, self.time, self.events, self.pose, self.sk = arm, 0.0, [], None, None
        bones = []

        def walk(lst):
            for b in lst:
                bones.append(b)
                walk(b.children)
        walk([b for b in arm.data.bones if b.parent is None])
        at, mw = {b.name: i for i, b in enumerate(bones)}, arm.matrix_world
        nodes = [(b.name, at[b.parent.name] if b.parent else -1) for b in bones]
        self.fit = model.fit(nodes, [mw @ b.head_local for b in bones], self._surface(at), base, (0.0, 0.0, 1.0), roles)
        self.ch, self.names = self.fit.character, [b.name for b in bones]
        self.parents = [p for _, p in nodes]
        self.kit = kit if kit in cm.KITS and cm.kit_fits(self.ch, kit) else "hands"
        self.style = dict(cm.STYLE, **dict({"life": 1, "weight": 1, "ease": 1}, **(style or {})))
        f = self.fit
        c = [Vector(a) * f.scale for a in f.axes]                  # the character's axes in the scene
        self.frame = Matrix(((c[0].x, c[1].x, c[2].x, f.origin[0]), (c[0].y, c[1].y, c[2].y, f.origin[1]), (c[0].z, c[1].z, c[2].z, f.origin[2]), (0, 0, 0, 1)))
        self._rest = [mw @ b.matrix_local for b in bones]
        self._local = [b.matrix_local.copy() for b in bones]
        self.water, self.ground = None, self._ground(ground)
        if things:
            self.ch = f.character = dict(self.ch, things=dict(things))
        self.S = f.state(self.ground, seed)
        cm.manner(self.S, manner, much)
        self._quat = {}
        self.moved = {i for i in ([f.bones["hips"], f.bones["head"]] + f.bones["spine"] + f.bones["neck"] + f.bones["eyes"]
                                  + [leg.get(k) for leg in f.bones["leg"] for k in ("upper", "lower", "foot", "toe")]
                                  + [a.get(k) for a in f.bones["arm"] for k in ("collar", "upper", "lower", "hand")]
                                  + [b for a in f.bones["arm"] for g in a["fingers"] for b in g["bones"]]) if i is not None}

    def _surface(self, at):
        """Corners of the meshes at rest in the scene, each with the bone that carries most of it."""
        out = []
        for ob in model_of(self.arm):
            names, mw = [at.get(g.name) for g in ob.vertex_groups], ob.matrix_world
            step = max(1, len(ob.data.vertices) // 20000)
            for i in range(0, len(ob.data.vertices), step):
                v = ob.data.vertices[i]
                g = max(((g.weight, names[g.group]) for g in v.groups if g.group < len(names) and names[g.group] is not None), default=None)
                if g and g[0] > 0:
                    p = mw @ v.co
                    out.append((p.x, p.y, p.z, g[1]))
        return out

    def _ground(self, ground):
        if ground is None or callable(ground):                     # ground(x, z) in the character's own axes and metres
            return ground or (lambda x, z=0.0: 0.0)
        surface, inv, frame = ground_from(ground), 1 / self.fit.scale, self.frame

        def height(x, z=0.0):
            p = frame @ Vector((x, 0.0, z))
            q = from_blender(p)
            return (surface(q[0], q[2]) - self.fit.origin[2]) * inv
        return height

    def step(self, inputs=None, dt=1 / 30, substeps=2):
        """Move on by dt seconds.  Speeds and points in the inputs are the scene's: metres a second, Blender's coordinates."""
        k, inp = self.fit.scale, dict(inputs or {})
        if "speed" in inp:
            inp["speed"] = inp["speed"] / k ** 0.5
        for key in ("look", "aim"):
            if inp.get(key) is not None:
                inp[key] = self.to_character(inp[key])
        for key in ("take", "place"):
            if inp.get(key):
                inp[key] = dict(inp[key], at=self.to_character(inp[key]["at"]))
        self.S.life_now = self.style.get("life") or 0             # how restless empty hands are
        return Body.step(self, inp, dt / k ** 0.5, substeps)

    def to_character(self, v):
        return list(self.frame.inverted() @ Vector(v))

    def apply(self, frame=None):
        """Put the armature's bones where the pose has them; with a frame, key them there."""
        q, t = self.fit.pose(self.pose, self.S)
        inv, back, world = self.frame.inverted(), self.arm.matrix_world.inverted(), []
        for i, rest in enumerate(self._rest):
            turn = Quaternion((q[i][3], q[i][0], q[i][1], q[i][2])).to_matrix().to_4x4()
            move = Matrix.Translation(t[i]) @ turn @ Matrix.Translation([-x for x in self.fit.rest[i]])
            world.append(back @ self.frame @ move @ inv @ rest)
        hips = self.fit.bones["hips"]
        for i in self.moved:
            pb, par = self.arm.pose.bones[self.names[i]], self.parents[i]
            rel = (self._local[par].inverted() @ self._local[i]).inverted() @ (world[par].inverted() @ world[i]) if par >= 0 else self._local[i].inverted() @ world[i]
            loc, rot, _ = rel.decompose()
            if pb.rotation_mode != "QUATERNION":
                pb.rotation_mode = "QUATERNION"
            last = self._quat.get(i)
            if last is not None and rot.dot(last) < 0:
                rot.negate()
            self._quat[i] = pb.rotation_quaternion = rot
            if i == hips:
                pb.location = loc
                if frame is not None:
                    pb.keyframe_insert("location", frame=frame)
            if frame is not None:
                pb.keyframe_insert("rotation_quaternion", frame=frame)
        return q, t

    def joint(self, name):
        raise NotImplementedError("a Person has its own bones: read them from the armature")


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
