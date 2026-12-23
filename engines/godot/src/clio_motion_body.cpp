// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
#include "clio_motion_body.h"

#include <godot_cpp/core/class_db.hpp>
#include <godot_cpp/core/memory.hpp>
#include <godot_cpp/variant/basis.hpp>
#include <godot_cpp/variant/quaternion.hpp>

#include <cstring>
#include <unordered_map>

extern "C" {
#include "clio_motion.h"
}

using namespace godot;

// Godot (and glTF): x, y up, z forward for a model of templates/3d.  The library: x forward, y up, z to the right.
static inline double lib_x(const Vector3 &p) { return p.z; }
static inline double lib_z(const Vector3 &p) { return -p.x; }
static inline Vector3 to_godot(double x, double y, double z) { return Vector3(-z, y, x); }

ClioMotionBody::ClioMotionBody() {}

ClioMotionBody::~ClioMotionBody() {
	if (mem) {
		memfree(mem);
	}
}

String ClioMotionBody::version() {
	return String(cm_version());
}

bool ClioMotionBody::setup(const String &character) {
	if (mem) {
		memfree(mem);
		mem = nullptr;
	}
	void *m = memalloc(cm_body_size());
	if (cm_body_init(m, character.utf8().get_data(), nullptr) != 0) {
		memfree(m);
		return false;
	}
	mem = m;
	std::memset(input, 0, sizeof input);
	grid.clear();
	bone_of.clear();
	mapped_rig = String();
	mapped_skeleton = 0;
	mount.unref();
	return true;
}

void ClioMotionBody::ground_flat() {
	ERR_FAIL_NULL(mem);
	cm_body_ground_flat(mem);
	grid.clear();
}

// Heights (metres) on a grid in Godot's x and z: `along_x` by `along_z` points, `cell` apart, from `corner`;
// heights[ix * along_z + iz].  Beyond its edge the ground is the edge's height.
bool ClioMotionBody::ground_grid(const Vector3 &corner, double cell, int along_x, int along_z, const PackedFloat64Array &heights) {
	ERR_FAIL_NULL_V(mem, false);
	if (along_x < 2 || along_z < 2 || cell <= 0 || heights.size() < int64_t(along_x) * along_z) {
		return false;
	}
	// the library's grid runs along its own x (Godot's z) and z (Godot's -x): row j along its z, column i along its x
	std::vector<double> g(size_t(along_x) * along_z);
	for (int i = 0; i < along_z; i++) {              // the library's x: Godot's z
		for (int j = 0; j < along_x; j++) {          // the library's z: Godot's -x, so from the far side back
			g[size_t(j) * along_z + i] = heights[int64_t(along_x - 1 - j) * along_z + i];
		}
	}
	grid.swap(g);
	double x0 = corner.z, z0 = -(corner.x + cell * (along_x - 1));
	if (cm_body_ground_grid(mem, x0, z0, cell, along_z, along_x, grid.data()) != 0) {
		grid.clear();
		cm_body_ground_flat(mem);
		return false;
	}
	return true;
}

void ClioMotionBody::water(double level) {
	ERR_FAIL_NULL(mem);
	cm_body_water(mem, 1, level);
}

void ClioMotionBody::no_water() {
	ERR_FAIL_NULL(mem);
	cm_body_water(mem, 0, 0.0);
}

void ClioMotionBody::reset() {
	ERR_FAIL_NULL(mem);
	cm_body_reset(mem);
}

void ClioMotionBody::place(const Vector3 &at, double yaw) {
	ERR_FAIL_NULL(mem);
	cm_body_place(mem, lib_x(at), lib_z(at), -yaw);
}

void ClioMotionBody::set_input(int index, double value) {
	ERR_FAIL_INDEX(index, 82);
	input[index] = value;
}

double ClioMotionBody::get_input(int index) const {
	ERR_FAIL_INDEX_V(index, 82, 0.0);
	return input[index];
}

void ClioMotionBody::set_speed(double v) { input[0] = v; }
void ClioMotionBody::set_steer(double steer) { input[2] = -steer; }                  // positive: towards Godot's +x
void ClioMotionBody::set_travel(double yaw_from_facing) { input[5] = -yaw_from_facing; }
void ClioMotionBody::face(double yaw) { input[3] = 1; input[4] = -yaw; }
void ClioMotionBody::face_freely() { input[3] = 0; }
void ClioMotionBody::aim_at(const Vector3 &p) { input[19] = 3; input[20] = lib_x(p); input[21] = p.y; input[22] = lib_z(p); }
void ClioMotionBody::aim_nowhere() { input[19] = 0; }
void ClioMotionBody::set_armed(bool armed) { input[24] = armed ? 1 : 0; }
void ClioMotionBody::set_fire(bool fire) { input[23] = fire ? 1 : 0; }
void ClioMotionBody::set_kit(int kit) { input[25] = kit; }
void ClioMotionBody::jump(double part) { input[6] = part > 0 ? part : 1.0; }
void ClioMotionBody::hit(const Vector3 &i) { input[7] = 1; input[8] = lib_x(i); input[9] = i.y; input[10] = lib_z(i); }
void ClioMotionBody::die(const Vector3 &i) { input[78] = 2; input[79] = lib_x(i); input[80] = i.y; input[81] = lib_z(i); }
void ClioMotionBody::bite() { input[55] = 1; }

void ClioMotionBody::take(const Vector3 &at, int item, int hand) {
	ERR_FAIL_NULL(mem);
	double p[3] = { lib_x(at), at.y, lib_z(at) };
	cm_body_take(mem, p, hand, item);
}

void ClioMotionBody::put(const Vector3 &at) {
	ERR_FAIL_NULL(mem);
	double p[3] = { lib_x(at), at.y, lib_z(at) };
	cm_body_put(mem, p);
}

void ClioMotionBody::dive(double metres) {
	ERR_FAIL_NULL(mem);
	cm_body_dive(mem, metres);
}

// people: how alive (0..1), and whose ways (0: the average person's)
void ClioMotionBody::life(double amount, int seed) {
	ERR_FAIL_NULL(mem);
	cm_body_life(mem, amount, seed);
}

// a point to look at without aiming at it, from now on
void ClioMotionBody::look_at(const Vector3 &p) {
	ERR_FAIL_NULL(mem);
	const double at[3] = { lib_x(p), p.y, lib_z(p) };
	cm_body_look(mem, at);
}

void ClioMotionBody::look_anywhere() {
	ERR_FAIL_NULL(mem);
	cm_body_look(mem, nullptr);
}

void ClioMotionBody::dart() {
	ERR_FAIL_NULL(mem);
	cm_body_dart(mem);
}

// c/clio_motion.h, cm_body_call: 1 dive in, 2 out of the water, 3 take off, 4 land, 9 stand up, 11 dismount ...
// (the arguments in the library's own axes).
bool ClioMotionBody::call_mode(int call, const PackedFloat64Array &args) {
	ERR_FAIL_NULL_V(mem, false);
	double a[6] = { 0 };
	for (int i = 0; i < 6 && i < args.size(); i++) {
		a[i] = args[i];
	}
	bool done = cm_body_call(mem, call, a) == 1;
	if (call == 11) {
		mount.unref();
	}
	return done;
}

bool ClioMotionBody::ride(const Ref<ClioMotionBody> &mount_body) {
	ERR_FAIL_NULL_V(mem, false);
	if (mount_body.is_null() || !mount_body->mem || cm_body_mount(mem, mount_body->mem) == 0) {
		return false;
	}
	mount = mount_body;                  // kept while ridden; each frame, step the mount first, then the rider
	return true;
}

bool ClioMotionBody::step(double seconds) {
	ERR_FAIL_NULL_V(mem, false);
	static const int once[] = { 6, 7, 14, 26, 27, 31, 42, 45, 54, 55, 59, 63, 67, 71, 78 };
	bool ok = cm_body_step(mem, input, seconds) == 0;
	for (int k : once) {
		input[k] = 0;                    // what is asked for once is not asked again
	}
	return ok;
}

Vector3 ClioMotionBody::get_position() const {
	ERR_FAIL_NULL_V(mem, Vector3());
	double s[8];
	cm_body_state(mem, s);
	return to_godot(s[0], s[4], s[1]);   // the root: its height is the middle number
}

double ClioMotionBody::get_yaw() const {
	ERR_FAIL_NULL_V(mem, 0.0);
	double s[8];
	cm_body_state(mem, s);
	return -s[2];
}

double ClioMotionBody::get_speed() const {
	ERR_FAIL_NULL_V(mem, 0.0);
	double s[8];
	cm_body_state(mem, s);
	return s[3];
}

int ClioMotionBody::get_mode() const {
	ERR_FAIL_NULL_V(mem, 0);
	double s[8];
	cm_body_state(mem, s);
	return int(s[5]);
}

bool ClioMotionBody::is_at_rest() const {
	ERR_FAIL_NULL_V(mem, false);
	double s[8];
	cm_body_state(mem, s);
	return s[6] != 0;
}

PackedInt32Array ClioMotionBody::events() {
	PackedInt32Array out;
	ERR_FAIL_NULL_V(mem, out);
	int counts[CM_NEV] = { 0 };
	cm_body_events_n(mem, counts, CM_NEV);
	out.resize(CM_NEV);
	for (int i = 0; i < CM_NEV; i++) {
		out[i] = counts[i];
	}
	return out;
}

String ClioMotionBody::rig_name() {
	ERR_FAIL_NULL_V(mem, String());
	return String(cm_body_rig(mem));
}

int ClioMotionBody::joint_count() {
	ERR_FAIL_NULL_V(mem, 0);
	double j[12 * CM_MAX_JOINTS];
	int n = cm_body_joints(mem, j);
	return n > 0 ? n : 0;
}

String ClioMotionBody::joint_name(int joint) {
	ERR_FAIL_NULL_V(mem, String());
	return String(cm_body_joint_name(mem, joint));
}

int ClioMotionBody::joint_parent(int joint) {
	ERR_FAIL_NULL_V(mem, -1);
	return cm_body_joint_parent(mem, joint);
}

static Transform3D transform_of(const double *m) {
	return Transform3D(Basis(Vector3(m[0], m[1], m[2]), Vector3(m[4], m[5], m[6]), Vector3(m[8], m[9], m[10])), Vector3(m[12], m[13], m[14]));
}

// What takes anything bound to the joint from the template pose to where it is now: now = move * rest.
Transform3D ClioMotionBody::joint_move(int joint) {
	ERR_FAIL_NULL_V(mem, Transform3D());
	double m[16 * CM_MAX_JOINTS];
	int n = cm_body_moves(mem, m);
	ERR_FAIL_INDEX_V(joint, n, Transform3D());
	return transform_of(m + 16 * joint);
}

Vector3 ClioMotionBody::joint_position(int joint) {
	ERR_FAIL_NULL_V(mem, Vector3());
	double j[12 * CM_MAX_JOINTS];
	int n = cm_body_joints(mem, j);
	ERR_FAIL_INDEX_V(joint, n, Vector3());
	return to_godot(j[12 * joint], j[12 * joint + 1], j[12 * joint + 2]);
}

// The stand-in model's solid parts in the template pose, nine numbers each: the joint that carries it, the capsule's
// two ends (a ball has them the same), its radius, its colour as 0xRRGGBB.  joint_move(joint) * an end is where it is now.
PackedFloat64Array ClioMotionBody::capsules() {
	PackedFloat64Array out;
	ERR_FAIL_NULL_V(mem, out);
	double c[9 * CM_MAX_PARTS];
	int n = cm_body_capsules(mem, c);
	if (n > 0) {
		out.resize(9 * n);
		for (int i = 0; i < 9 * n; i++) {
			out[i] = c[i];
		}
	}
	return out;
}

bool ClioMotionBody::map_bones(Skeleton3D *skeleton, int joints) {
	bone_of.assign(size_t(joints), -1);
	int found = 0;
	for (int j = 0; j < joints; j++) {
		bone_of[size_t(j)] = skeleton->find_bone(String(cm_body_joint_name(mem, j)));
		found += bone_of[size_t(j)] >= 0;
	}
	mapped_rig = String(cm_body_rig(mem));
	mapped_skeleton = skeleton->get_instance_id();
	return found == joints;
}

// Puts the skeleton's bones where the pose has the joints.  The skeleton is one imported from templates/3d (or a
// model built on that rig): bones are found by name.  Returns how many bones were posed, or -1 if the pose fits no
// rig; fewer than joint_count() means the skeleton lacks some of the rig's bones (another kit's, most likely).
int ClioMotionBody::pose(Skeleton3D *skeleton) {
	ERR_FAIL_NULL_V(mem, -1);
	ERR_FAIL_NULL_V(skeleton, -1);
	double m[16 * CM_MAX_JOINTS];
	int n = cm_body_moves(mem, m);
	if (n <= 0) {
		return -1;
	}
	if (int(bone_of.size()) != n || mapped_skeleton != skeleton->get_instance_id() || mapped_rig != String(cm_body_rig(mem))) {
		map_bones(skeleton, n);
	}
	std::vector<Transform3D> now(static_cast<size_t>(n));
	std::unordered_map<int, int> joint_of;
	for (int j = 0; j < n; j++) {
		int b = bone_of[size_t(j)];
		if (b >= 0) {
			now[size_t(j)] = transform_of(m + 16 * j) * skeleton->get_bone_global_rest(b);
			joint_of[b] = j;
		}
	}
	int posed = 0;
	for (int j = 0; j < n; j++) {
		int b = bone_of[size_t(j)];
		if (b < 0) {
			continue;
		}
		int pb = skeleton->get_bone_parent(b);
		Transform3D local = now[size_t(j)];
		if (pb >= 0) {
			auto it = joint_of.find(pb);
			Transform3D parent = it != joint_of.end() ? now[size_t(it->second)] : skeleton->get_bone_global_rest(pb);
			local = parent.affine_inverse() * now[size_t(j)];
		}
		skeleton->set_bone_pose_position(b, local.origin);
		skeleton->set_bone_pose_rotation(b, local.basis.get_rotation_quaternion());
		skeleton->set_bone_pose_scale(b, local.basis.get_scale());
		posed++;
	}
	return posed;
}

void ClioMotionBody::_bind_methods() {
	ClassDB::bind_static_method("ClioMotionBody", D_METHOD("version"), &ClioMotionBody::version);
	ClassDB::bind_method(D_METHOD("setup", "character"), &ClioMotionBody::setup);
	ClassDB::bind_method(D_METHOD("is_ready"), &ClioMotionBody::is_ready);
	ClassDB::bind_method(D_METHOD("ground_flat"), &ClioMotionBody::ground_flat);
	ClassDB::bind_method(D_METHOD("ground_grid", "corner", "cell", "along_x", "along_z", "heights"), &ClioMotionBody::ground_grid);
	ClassDB::bind_method(D_METHOD("water", "level"), &ClioMotionBody::water);
	ClassDB::bind_method(D_METHOD("no_water"), &ClioMotionBody::no_water);
	ClassDB::bind_method(D_METHOD("reset"), &ClioMotionBody::reset);
	ClassDB::bind_method(D_METHOD("place", "at", "yaw"), &ClioMotionBody::place);
	ClassDB::bind_method(D_METHOD("set_input", "index", "value"), &ClioMotionBody::set_input);
	ClassDB::bind_method(D_METHOD("get_input", "index"), &ClioMotionBody::get_input);
	ClassDB::bind_method(D_METHOD("set_speed", "metres_a_second"), &ClioMotionBody::set_speed);
	ClassDB::bind_method(D_METHOD("set_steer", "steer"), &ClioMotionBody::set_steer);
	ClassDB::bind_method(D_METHOD("set_travel", "yaw_from_facing"), &ClioMotionBody::set_travel);
	ClassDB::bind_method(D_METHOD("face", "yaw"), &ClioMotionBody::face);
	ClassDB::bind_method(D_METHOD("face_freely"), &ClioMotionBody::face_freely);
	ClassDB::bind_method(D_METHOD("aim_at", "point"), &ClioMotionBody::aim_at);
	ClassDB::bind_method(D_METHOD("aim_nowhere"), &ClioMotionBody::aim_nowhere);
	ClassDB::bind_method(D_METHOD("set_armed", "armed"), &ClioMotionBody::set_armed);
	ClassDB::bind_method(D_METHOD("set_fire", "fire"), &ClioMotionBody::set_fire);
	ClassDB::bind_method(D_METHOD("set_kit", "kit"), &ClioMotionBody::set_kit);
	ClassDB::bind_method(D_METHOD("jump", "part"), &ClioMotionBody::jump, DEFVAL(1.0));
	ClassDB::bind_method(D_METHOD("hit", "impulse"), &ClioMotionBody::hit);
	ClassDB::bind_method(D_METHOD("die", "impulse"), &ClioMotionBody::die, DEFVAL(Vector3()));
	ClassDB::bind_method(D_METHOD("bite"), &ClioMotionBody::bite);
	ClassDB::bind_method(D_METHOD("take", "at", "item", "hand"), &ClioMotionBody::take, DEFVAL(0));
	ClassDB::bind_method(D_METHOD("put", "at"), &ClioMotionBody::put);
	ClassDB::bind_method(D_METHOD("dive", "metres"), &ClioMotionBody::dive);
	ClassDB::bind_method(D_METHOD("dart"), &ClioMotionBody::dart);
	ClassDB::bind_method(D_METHOD("life", "amount", "seed"), &ClioMotionBody::life, DEFVAL(0));
	ClassDB::bind_method(D_METHOD("look_at", "point"), &ClioMotionBody::look_at);
	ClassDB::bind_method(D_METHOD("look_anywhere"), &ClioMotionBody::look_anywhere);
	ClassDB::bind_method(D_METHOD("call_mode", "call", "args"), &ClioMotionBody::call_mode, DEFVAL(PackedFloat64Array()));
	ClassDB::bind_method(D_METHOD("ride", "mount_body"), &ClioMotionBody::ride);
	ClassDB::bind_method(D_METHOD("step", "seconds"), &ClioMotionBody::step);
	ClassDB::bind_method(D_METHOD("get_position"), &ClioMotionBody::get_position);
	ClassDB::bind_method(D_METHOD("get_yaw"), &ClioMotionBody::get_yaw);
	ClassDB::bind_method(D_METHOD("get_speed"), &ClioMotionBody::get_speed);
	ClassDB::bind_method(D_METHOD("get_mode"), &ClioMotionBody::get_mode);
	ClassDB::bind_method(D_METHOD("is_at_rest"), &ClioMotionBody::is_at_rest);
	ClassDB::bind_method(D_METHOD("events"), &ClioMotionBody::events);
	ClassDB::bind_method(D_METHOD("rig_name"), &ClioMotionBody::rig_name);
	ClassDB::bind_method(D_METHOD("joint_count"), &ClioMotionBody::joint_count);
	ClassDB::bind_method(D_METHOD("joint_name", "joint"), &ClioMotionBody::joint_name);
	ClassDB::bind_method(D_METHOD("joint_parent", "joint"), &ClioMotionBody::joint_parent);
	ClassDB::bind_method(D_METHOD("joint_move", "joint"), &ClioMotionBody::joint_move);
	ClassDB::bind_method(D_METHOD("joint_position", "joint"), &ClioMotionBody::joint_position);
	ClassDB::bind_method(D_METHOD("capsules"), &ClioMotionBody::capsules);
	ClassDB::bind_method(D_METHOD("pose", "skeleton"), &ClioMotionBody::pose);
}
