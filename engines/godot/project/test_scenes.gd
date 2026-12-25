# SPDX-License-Identifier: Apache-2.0
# Copyright 2026 Daniel Sandner
#
# Test scenes for Godot: the library (the ClioMotionBody class of this project's extension) drives skeletons
# imported from templates/3d, and what Godot then has is measured.
#
#     godot --headless --path engines/godot/project          prints the measurements and exits (1 if any is out)
#     godot --path engines/godot/project                     the same, then stays open with bodies crossing hills
#
# parade     every character, driven live: how far Godot's bones are from the library's joints
# aim        a target going all the way round a soldier, up and down: the weapon against the line to the target
# ground     bodies cross hills given to the library as a grid of heights: no part under the ground, feet on it
# colliders  the body's solid parts as capsule shapes on the bones (for cloth, spring bones, hits): where the
#            engine has them against where the pose has the parts
# falls      people pushed over from all sides: which way they go, no joint in the ground, up again; a box to trip over
# blades     two with sword and shield: a blow is seen coming and stopped by the shield, or lands; a katana drawn with a cut,
#            met by a longsword, and put away
# tools      each tool at work: where to stand, the blows, the head where it should land, a throw
# flight     a person on wings: off the ground, round and down again, with his wings as a mesh
extends Node3D

const HZ := 60.0
const NAMES := ["soldier", "mech", "quad", "hyena", "horse", "raptor", "spider", "scorpion", "mantis", "wasp", "dragon",
	"octopus", "person", "technician", "scientist", "hazmat", "woman", "gunner", "fish", "shark", "commando", "eel",
	"snake", "worm", "blob"]
const EV_FIRE := 3

var failed := 0
var templates := ""
var live: Array = []


func ok(cond: bool, text: String) -> void:
	print(("ok    " if cond else "FAIL  ") + text)
	if not cond:
		failed += 1


func find_skeleton(node: Node) -> Skeleton3D:
	if node is Skeleton3D:
		return node as Skeleton3D
	for c in node.get_children():
		var s: Skeleton3D = find_skeleton(c)
		if s != null:
			return s
	return null


# A body of the library and the model it drives: {"body", "skeleton", "model", "name"}; null if either is missing.
func make(character: String, at: Vector3 = Vector3.ZERO, yaw: float = 0.0) -> Dictionary:
	var body := ClioMotionBody.new()
	if not body.setup(character):
		return {}
	if at != Vector3.ZERO or yaw != 0.0:
		body.place(at, yaw)
	body.step(1.0 / HZ)
	var doc := GLTFDocument.new()
	var state := GLTFState.new()
	if doc.append_from_file(templates + body.rig_name() + ".glb", state) != OK:
		return {}
	var model: Node = doc.generate_scene(state)
	if model == null:
		return {}
	add_child(model)
	var skeleton: Skeleton3D = find_skeleton(model)
	if skeleton == null:
		return {}
	return {"body": body, "skeleton": skeleton, "model": model, "name": character}


# How far Godot has each bone from the library's joint, at most (metres, in the skeleton's own space).
func bones_off(b: Dictionary) -> float:
	var body: ClioMotionBody = b["body"]
	var skeleton: Skeleton3D = b["skeleton"]
	var worst := 0.0
	for j in body.joint_count():
		var bone := skeleton.find_bone(body.joint_name(j))
		if bone < 0:
			return 1.0
		worst = maxf(worst, skeleton.get_bone_global_pose(bone).origin.distance_to(body.joint_position(j)))
	return worst


func clear(list: Array) -> void:
	for b in list:
		(b["model"] as Node).queue_free()


# ---------------------------------------------------------------- parade
func scene_parade() -> void:
	var bodies: Array = []
	for i in NAMES.size():
		var b := make(NAMES[i], Vector3((i % 9 - 4) * 3.2, 0.0, -5.0 * (i / 9)), 0.0)
		if not b.is_empty():
			bodies.append(b)
	ok(bodies.size() == NAMES.size(), "parade: all %d characters have a model in templates/3d with a skeleton (%d found)" % [NAMES.size(), bodies.size()])
	var worst := 0.0
	var where := ""
	var unposed := ""
	var started := Time.get_ticks_usec()
	for f in 150:
		for b in bodies:
			var body: ClioMotionBody = b["body"]
			body.set_speed(1.0 if f > 16 else 0.0)
			body.step(1.0 / HZ)
			if body.pose(b["skeleton"]) != body.joint_count() and unposed.find(b["name"]) < 0:
				unposed += b["name"] + " "
		if f % 10 == 9:
			for b in bodies:
				var d := bones_off(b)
				if d > worst:
					worst = d
					where = "%s, step %d" % [b["name"], f]
	var per := float(Time.get_ticks_usec() - started) / (150.0 * maxi(bodies.size(), 1))
	ok(unposed == "", "parade: every joint of every rig found its bone by name" + ("" if unposed == "" else " (not: %s)" % unposed))
	ok(worst < 1e-3, "parade: Godot's bones are where the library's joints are, within %.3f mm (%s); %.0f microseconds a body a step" % [worst * 1000.0, where, per])
	var still := ""
	for b in bodies:
		var body: ClioMotionBody = b["body"]
		if body.get_speed() < 0.02:
			still += b["name"] + " "
	ok(still == "", "parade: every body is moving" + ("" if still == "" else " (not: %s)" % still))
	clear(bodies)


# ---------------------------------------------------------------- aim
func barrel(body: ClioMotionBody, weapon: int, a: Vector3, b: Vector3) -> Array:
	var m: Transform3D = body.joint_move(weapon)
	return [m * a, m * b]


func scene_aim() -> void:
	var s := make("soldier")
	if s.is_empty():
		ok(false, "aim: no soldier")
		return
	var body: ClioMotionBody = s["body"]
	var weapon := -1
	for j in body.joint_count():
		if body.joint_name(j) == "Weapon":
			weapon = j
	var caps: PackedFloat64Array = body.capsules()
	var a := Vector3.ZERO
	var b := Vector3.ZERO
	for i in caps.size() / 9:                     # the longest part the weapon's joint carries is its barrel's line
		var p := Vector3(caps[9 * i + 1], caps[9 * i + 2], caps[9 * i + 3])
		var q := Vector3(caps[9 * i + 4], caps[9 * i + 5], caps[9 * i + 6])
		if int(caps[9 * i]) == weapon and p.distance_to(q) > a.distance_to(b):
			a = p
			b = q
	if weapon < 0 or a.distance_to(b) < 0.1:
		ok(false, "aim: the soldier's rig has no Weapon joint with a barrel")
		return
	body.set_armed(true)
	var reach := deg_to_rad(40.0)
	var flip := false
	var track: Array = []
	var shots: Array = []
	var last := 99.0
	var worst_after := 0.0
	var off := 0.0
	for f in range(1, int(14 * HZ) + 1):
		var t := f / HZ
		var at := body.get_position()
		var ang := TAU * t / 7.0
		var target := Vector3(at.x + 8.0 * sin(ang), 1.4 + 2.6 * sin(TAU * t / 4.3), at.z + 8.0 * cos(ang))
		var want := atan2(target.x - at.x, target.z - at.z)
		var yaw := body.get_yaw()
		body.aim_at(target)
		if absf(wrapf(want - yaw, -PI, PI)) > reach:
			body.face(want)                       # past the arc the torso reaches, the scene turns his feet
		elif t > 7.0:
			body.face(yaw)
		else:
			body.face_freely()
		if t > 7.0:                               # walk along +z whatever way he faces, firing when on the target
			body.set_speed(1.4)
			body.set_travel(wrapf(0.0 - yaw, -PI, PI))
			body.set_fire(last < 3.0)
		body.step(1.0 / HZ)
		var fired: int = body.events()[EV_FIRE]
		body.pose(s["skeleton"])
		var line := barrel(body, weapon, a, b)
		var from: Vector3 = line[1] if not flip else line[0]
		var dir: Vector3 = (line[1] - line[0]) * (-1.0 if flip else 1.0)
		var e := rad_to_deg(dir.angle_to(target - from))
		if f == int(HZ) and e > 90.0:             # which end is the muzzle: settled on the target, it is the near one
			flip = true
			e = 180.0 - e
		for k in fired:
			shots.append(last)                    # where the barrel was as the round left: before the recoil
		last = e
		if t > 1.0 and t <= 7.0:
			track.append(e)
		elif t > 7.0:
			worst_after = maxf(worst_after, e)
		if f % 20 == 0:
			off = maxf(off, bones_off(s))
	track.sort()
	shots.sort()
	ok(off < 1e-3, "aim: bones on the library's joints within %.3f mm" % (off * 1000.0))
	ok(track[int(track.size() * 0.9)] < 5.0 and track[track.size() - 1] < 8.0,
		"aim: a target going all the way round at 51 degrees a second, up and down - the weapon is within %.1f degrees of it half the time, %.1f for nine tenths, %.1f at worst" % [track[track.size() / 2], track[int(track.size() * 0.9)], track[track.size() - 1]])
	ok(shots.size() > 20 and shots[shots.size() - 1] < 5.0,
		"aim: walking one way and facing another he fires %d rounds; as each leaves the barrel is within %.1f degrees of the target at worst; the recoil then throws it up to %.0f degrees off" % [shots.size(), (shots[shots.size() - 1] if shots.size() > 0 else 0.0), worst_after])
	clear([s])


# ---------------------------------------------------------------- ground
func hill(x: float, z: float) -> float:
	return 0.30 * sin(0.40 * z) * cos(0.35 * x) + 0.10 * sin(0.9 * z - 0.6 * x) + 0.03 * z


func hills_grid() -> Dictionary:
	var corner := Vector3(-22.0, 0.0, -6.0)
	var cell := 0.25
	var nx := 177
	var nz := 281
	var heights := PackedFloat64Array()
	heights.resize(nx * nz)
	for ix in nx:
		for iz in nz:
			heights[ix * nz + iz] = hill(corner.x + cell * ix, corner.z + cell * iz)
	return {"corner": corner, "cell": cell, "nx": nx, "nz": nz, "heights": heights}


func scene_ground(keep: bool) -> void:
	var g := hills_grid()
	var names := ["soldier", "hyena", "horse", "raptor", "spider", "scorpion", "mech", "snake"]
	var bodies: Array = []
	for i in names.size():
		var b := make(names[i])
		if b.is_empty():
			ok(false, "ground: no %s" % names[i])
			continue
		var body: ClioMotionBody = b["body"]
		var gridded: bool = body.ground_grid(g["corner"], g["cell"], g["nx"], g["nz"], g["heights"])
		body.reset()
		body.place(Vector3((i - 3.5) * 3.0, 0.0, 0.0), 0.0)
		body.step(1.0 / HZ)
		b["gridded"] = gridded
		b["sink"] = 0.0
		b["low_min"] = 9.0
		b["low_max"] = -9.0
		b["caps"] = body.capsules()
		bodies.append(b)
	var off := 0.0
	for f in range(1, int(8 * HZ) + 1):
		for b in bodies:
			var body: ClioMotionBody = b["body"]
			body.set_speed(1.2 if f > 20 else 0.0)
			body.set_steer(0.2 * sin(f / 80.0))
			body.step(1.0 / HZ)
			body.pose(b["skeleton"])
			if f % 10 == 0 and f > 60:                # the body's solid parts against the hills
				var caps: PackedFloat64Array = b["caps"]
				var low := 9.0
				for i in caps.size() / 9:
					var m: Transform3D = body.joint_move(int(caps[9 * i]))
					for h in 2:
						var p: Vector3 = m * Vector3(caps[9 * i + 1 + 3 * h], caps[9 * i + 2 + 3 * h], caps[9 * i + 3 + 3 * h])
						var up := p.y - hill(p.x, p.z)
						b["sink"] = maxf(b["sink"], -up)
						low = minf(low, up - caps[9 * i + 7])
				b["low_min"] = minf(b["low_min"], low)
				b["low_max"] = maxf(b["low_max"], low)
		if f % 60 == 0:
			for b in bodies:
				off = maxf(off, bones_off(b))
	ok(off < 1e-3, "ground: bones on the library's joints within %.3f mm, on hills" % (off * 1000.0))
	for b in bodies:
		var body: ClioMotionBody = b["body"]
		var went := body.get_position().z
		ok(b["gridded"] and went > 2.0, "ground: %s took the grid and crossed %.1f m of hills" % [b["name"], went])
		ok(b["sink"] < 0.04, "ground: %s - the axis of its deepest part is %.0f mm under the ground" % [b["name"], maxf(b["sink"], 0.0) * 1000.0])
		ok(b["low_min"] > -0.12 and b["low_max"] < 0.12, "ground: %s - its lowest part's skin is between %.0f mm under and %.0f mm over the ground" % [b["name"], maxf(-b["low_min"], 0.0) * 1000.0, maxf(b["low_max"], 0.0) * 1000.0])
	if keep:
		live = bodies
	else:
		clear(bodies)


# ---------------------------------------------------------------- colliders
func scene_colliders() -> void:
	var s := make("person")
	if s.is_empty():
		ok(false, "colliders: no person")
		return
	var body: ClioMotionBody = s["body"]
	var skeleton: Skeleton3D = s["skeleton"]
	var caps: PackedFloat64Array = body.capsules()
	var shapes: Array = []
	for i in caps.size() / 9:
		var joint := int(caps[9 * i])
		var a := Vector3(caps[9 * i + 1], caps[9 * i + 2], caps[9 * i + 3])
		var b := Vector3(caps[9 * i + 4], caps[9 * i + 5], caps[9 * i + 6])
		var r: float = caps[9 * i + 7]
		var bone := skeleton.find_bone(body.joint_name(joint))
		if bone < 0:
			continue
		var attach := BoneAttachment3D.new()
		skeleton.add_child(attach)
		attach.bone_name = body.joint_name(joint)
		var solid := AnimatableBody3D.new()
		solid.sync_to_physics = false
		attach.add_child(solid)
		var shape := CollisionShape3D.new()
		var capsule := CapsuleShape3D.new()
		capsule.radius = r
		capsule.height = a.distance_to(b) + 2.0 * r
		shape.shape = capsule
		solid.add_child(shape)
		var along := (b - a).normalized() if a.distance_to(b) > 1e-6 else Vector3.UP
		var side := along.cross(Vector3.RIGHT if absf(along.x) < 0.9 else Vector3.FORWARD).normalized()
		var frame := Transform3D(Basis(side, along, side.cross(along)), (a + b) * 0.5)
		solid.transform = skeleton.get_bone_global_rest(bone).affine_inverse() * frame      # in the bone's own space
		shapes.append({"shape": shape, "joint": joint, "a": a, "b": b, "half": a.distance_to(b) * 0.5})
	ok(shapes.size() == caps.size() / 9 and shapes.size() > 10, "colliders: a capsule shape on a bone for each of the person's %d solid parts" % (caps.size() / 9))
	var worst := 0.0
	for f in 90:
		body.set_speed(0.0 if f < 10 else 1.4 if f < 50 else 4.0)
		body.set_steer(0.5 if f > 60 else 0.0)
		body.step(1.0 / HZ)
		body.pose(skeleton)
		var want: Array = []
		for c in shapes:
			var m: Transform3D = body.joint_move(c["joint"])
			want.append([m * c["a"], m * c["b"]])
		await get_tree().process_frame            # the attachments follow the skeleton when the frame is made
		for k in shapes.size():
			var c: Dictionary = shapes[k]
			var t: Transform3D = skeleton.global_transform.affine_inverse() * (c["shape"] as CollisionShape3D).global_transform
			var up := t.basis.y.normalized() * c["half"]
			worst = maxf(worst, (t.origin - up).distance_to(want[k][0]))
			worst = maxf(worst, (t.origin + up).distance_to(want[k][1]))
	ok(worst < 2e-3, "colliders: standing, walking, running and turning, the engine has each capsule within %.2f mm of where the pose has the part" % (worst * 1000.0))
	clear([s])


# ---------------------------------------------------------------- falls
const FALLEN := 7
const EV_TRIP := 35

func scene_falls() -> void:
	var bodies: Array = []
	for i in 8:
		var b := make("person" if i % 2 == 0 else "soldier", Vector3(4.0 * (i - 3.5), 0.0, 0.0))
		if b.is_empty():
			ok(false, "falls: no body")
			return
		(b["body"] as ClioMotionBody).minds(0.0, 1.0, 0.5)
		bodies.append(b)
	var from: Array = []
	var went := 0
	var fell := 0
	var up := 0
	var low := 9.0
	var worst := 0.0
	for f in int(9.0 * HZ):
		for i in bodies.size():
			var body: ClioMotionBody = bodies[i]["body"]
			var push := Vector3(300.0 * sin(TAU * i / 8.0), 0.0, 300.0 * cos(TAU * i / 8.0))
			if f == 60:
				from.append(body.get_position())
				fell += 1 if body.knock(push) == 4 else 0
			body.step(1.0 / HZ)
			if f == 170 and (body.get_position() - from[i]).dot(push) > 0.0:
				went += 1
			if f % 20 == 0:
				body.pose(bodies[i]["skeleton"])
				worst = maxf(worst, bones_off(bodies[i]))
				if body.get_mode() == FALLEN:
					for j in body.joint_count():
						if body.joint_name(j) != "Carry":
							low = minf(low, body.joint_position(j).y)
	for b in bodies:
		up += 1 if (b["body"] as ClioMotionBody).get_mode() == 0 else 0
	ok(worst < 1e-3, "falls: Godot's bones on the library's joints within %.3f mm, lying down too" % (worst * 1000.0))
	ok(fell == 8 and went == 8, "falls: %d of 8 go down, %d the way they were pushed" % [fell, went])
	ok(low > -0.01, "falls: the lowest joint is %.0f mm over the ground" % (low * 1000.0))
	ok(up == 8, "falls: %d of 8 are on their feet again" % up)
	clear(bodies)
	var w := ClioMotionBody.new()
	w.setup("person")
	w.minds(0.0, 1.0, 0.5)
	w.add_thing(Vector3(0.0, 0.0, 3.0), Vector3(1.6, 0.2, 0.2))
	w.set_speed(3.0)
	var trips := 0
	for f in int(4.0 * HZ):
		w.step(1.0 / HZ)
		trips += w.events()[EV_TRIP]
	ok(trips > 0, "falls: over a box he does not see he trips")


# ---------------------------------------------------------------- blades
const EV_STRIKE := 10
const EV_SCABBARD := 43


func scene_blades() -> void:
	var met := [0, 0]
	var off := [9.0, 9.0]
	var seen := 0.0
	var there := Transform3D(Basis(Vector3.UP, PI), Vector3(0.0, 0.0, 1.62))      # how the other one's space lies in the first one's
	var aim := Vector3(0.0, 1.62, 1.62)
	for wards in 2:
		var a := ClioMotionBody.new()
		var b := ClioMotionBody.new()
		a.setup("soldier")
		b.setup("soldier")
		a.set_armed(true)
		a.set_kit(3)
		b.set_armed(wards == 1)
		b.set_kit(3 if wards == 1 else 4)
		for f in 300:
			if f == 180:
				a.strike(1, aim)
			a.near_body(b, 1, there)
			a.step(1.0 / HZ)
			seen = maxf(seen, a.coming())
			if wards == 1 and not b.parry(a, 0, there.affine_inverse()):
				b.stop_parry()
			var m := a.met()
			if not m.is_empty():
				met[wards] = m["what"]
				off[wards] = (m["at"] as Vector3).distance_to(aim)
				b.struck(m["what"], there.basis.inverse() * (m["push"] as Vector3))
			b.step(1.0 / HZ)
	ok(met[1] == 5 and met[0] == 1 and off[0] < 0.25 and seen > 0.3 and seen < 0.8,
			"blades: a blow is seen %.2f s before it lands; warded off it meets %d (5: the shield), and otherwise %d (1: the head), %.0f cm from where it was aimed" % [seen, met[1], met[0], off[0] * 100.0])
	# a katana out of its scabbard with a cut, a longsword in the way of the next one, and home again
	var k := ClioMotionBody.new()
	var l := ClioMotionBody.new()
	k.setup("soldier")
	l.setup("soldier")
	k.set_kit(14)
	l.set_kit(13)
	k.set_armed(false)
	l.set_armed(true)
	l.hold_sword(2)
	var opposite := Transform3D(Basis(Vector3.UP, PI), Vector3(0.0, 0.0, 1.7))
	var ways := []
	var by := 0
	var drawn := 0.0
	var held := 0.0
	var cut := false
	for f in 800:
		if f == 200:
			k.set_armed(true)
			k.swing(6)
		if f == 420:
			k.strike(2, Vector3(0.0, 1.62, 1.7))
		if f == 560:
			k.set_armed(false)
		if f > 300 and f < 560:
			k.near_body(l, 1, opposite)
		else:
			k.near_body(null)
		k.step(1.0 / HZ)
		if f > 300 and not l.parry(k, 0, opposite.affine_inverse()):
			l.stop_parry()
		var m := k.met()
		if not m.is_empty():
			by = m["what"]
			l.struck(m["what"], opposite.basis.inverse() * (m["push"] as Vector3))
		var h := k.happened()
		for e in h.size() / 11:
			if int(h[11 * e]) - 1 == EV_SCABBARD:
				ways.append(int(h[11 * e + 6]))
			if int(h[11 * e]) - 1 == EV_STRIKE and ways.size() == 2:
				cut = true
		drawn = maxf(drawn, k.drawn())
		var s := k.scabbard()
		if not s.is_empty():
			held = maxf(held, s["held"])
		l.step(1.0 / HZ)
	ok(cut and by == 6 and ways == [0, 1, 2, 3] and drawn == 1.0 and k.drawn() == 0.0 and held > 0.99 and k.reach_of(13) > k.reach_of(14),
			"blades: a katana is drawn with a cut (%s), its next blow meets %d (6: the longsword), and it goes home: %s, drawn %.2f, then %.2f" % [cut, by, ways, drawn, k.drawn()])


# ---------------------------------------------------------------- work with tools
func scene_tools() -> void:
	var names := ["hammer", "axe", "pickaxe", "shovel"]
	var at := [Vector3(-0.4, 1.02, 2.0), Vector3(1.0, 0.8, 3.0), Vector3(0.0, 0.1, 1.5), Vector3(-0.3, 0.0, 1.4)]
	var into := [Vector3.DOWN, Vector3(1.0, -0.35, 0.0), Vector3(0.0, -1.0, 0.3), Vector3(0.0, -0.9, 0.42)]
	var to := Vector3(1.6, 0.0, 0.3)
	var good := true
	var text := ""
	for i in 4:
		var b := ClioMotionBody.new()
		b.setup("person" if i % 2 == 1 else "soldier")
		var stand := b.stand_for(15 + i, at[i], into[i])
		good = good and not stand.is_empty()
		b.place(stand["at"], stand["yaw"])
		b.set_armed(true)
		b.set_kit(15 + i)
		var hits := 0
		var last := 0
		var off := 0.0
		var fast := 0.0
		for f in 600:
			if f == 120:
				b.work_at({"at": at[i], "into": into[i], "to": to})
			b.step(1.0 / HZ)
			var w := b.worked()
			if w.is_empty():
				continue
			if w["kind"] == 2 or w["kind"] == 3:
				off = maxf(off, (w["at"] as Vector3).distance_to(at[i]))
				fast = maxf(fast, w["speed"])
			if w["kind"] == 2 or w["kind"] == 5:
				hits += 1
			if w["kind"] == 5:
				var way: Vector3 = w["way"]
				good = good and last == 4 and way.y > 0.0 and (way * Vector3(1.0, 0.0, 1.0)).dot(to - (w["at"] as Vector3)) > 0.0 and (w["to"] as Vector3).distance_to(to) < 0.001
			last = w["kind"]
		good = good and hits >= [10, 3, 3, 1][i] and off < 0.001 and (i == 3 or fast > 3.0)
		text += "%s%s %d times (%.1f m/s)" % [", " if i > 0 else "", names[i], hits, fast]
	ok(good, "tools: in eight seconds " + text)


# ---------------------------------------------------------------- flight
func scene_flight() -> void:
	var b := make("person")
	if b.is_empty():
		ok(false, "flight: no body")
		return
	var body: ClioMotionBody = b["body"]
	body.wear(3)
	body.step(1.0 / HZ)
	ok(body.take_off(), "flight: he takes off")
	body.set_speed(5.0)
	body.set_height(2.5)
	var top := 0.0
	var worst := 0.0
	var corners := 0
	for f in int(8.0 * HZ):
		body.set_steer(0.6 if f > 200 else 0.0)
		body.step(1.0 / HZ)
		top = maxf(top, body.get_position().y)
		if f % 40 == 0:
			body.pose(b["skeleton"])
			worst = maxf(worst, bones_off(b))
			for side in 2:
				var mesh := ArrayMesh.new()
				mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, body.wing(side))
				corners = mesh.surface_get_array_len(0)
				if mesh.get_aabb().size.length() > 12.0:
					worst = 9.0
	ok(top > 2.0 and corners > 100, "flight: he is %.1f m up, on wings of %d corners" % [top, corners])
	ok(worst < 1e-3, "flight: Godot's bones on the library's joints within %.3f mm" % (worst * 1000.0))
	body.come_down()
	body.set_speed(1.0)
	body.set_steer(0.0)
	for f in int(8.0 * HZ):
		body.step(1.0 / HZ)
	ok(body.get_mode() == 0, "flight: and walks on")
	clear([b])


# ---------------------------------------------------------------- run
func look() -> void:
	var cam := Camera3D.new()
	add_child(cam)
	cam.position = Vector3(-16.0, 7.0, -8.0)
	cam.look_at(Vector3(0.0, 1.0, 12.0))
	cam.current = true
	var sun := DirectionalLight3D.new()
	add_child(sun)
	sun.rotation_degrees = Vector3(-50.0, 35.0, 0.0)
	sun.shadow_enabled = true
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for ix in range(-22, 22):
		for iz in range(-6, 64):
			var c := [Vector3(ix, hill(ix, iz), iz), Vector3(ix + 1, hill(ix + 1, iz), iz), Vector3(ix + 1, hill(ix + 1, iz + 1), iz + 1), Vector3(ix, hill(ix, iz + 1), iz + 1)]
			for k in [0, 2, 1, 0, 3, 2]:
				st.add_vertex(c[k])
	st.generate_normals()
	var land := MeshInstance3D.new()
	land.mesh = st.commit()
	var mat := StandardMaterial3D.new()
	mat.albedo_color = Color(0.42, 0.50, 0.36)
	mat.cull_mode = BaseMaterial3D.CULL_DISABLED
	land.material_override = mat
	add_child(land)


func _ready() -> void:
	templates = ProjectSettings.globalize_path("res://").path_join("../../../templates/3d/").simplify_path() + "/"
	var headless := DisplayServer.get_name() == "headless"
	print("Godot %s, CLIo Motion %s; models from %s" % [Engine.get_version_info()["string"], ClioMotionBody.version(), templates])
	scene_parade()
	scene_aim()
	await scene_colliders()
	scene_falls()
	scene_blades()
	scene_tools()
	scene_flight()
	scene_ground(not headless)
	print("scenes: all passed" if failed == 0 else "scenes: FAILED %d" % failed)
	if headless:
		get_tree().quit(1 if failed > 0 else 0)
	else:
		look()


func _process(delta: float) -> void:
	for b in live:
		var body: ClioMotionBody = b["body"]
		var at := body.get_position()
		body.set_steer(0.6 if at.z > 50.0 or absf(at.x) > 18.0 else 0.1)
		body.step(minf(delta, 1.0 / 20.0))
		body.pose(b["skeleton"])
