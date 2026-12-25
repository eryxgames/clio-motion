// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
#include "clio_motion_body.h"

#include <godot_cpp/core/class_db.hpp>
#include <godot_cpp/core/memory.hpp>
#include <godot_cpp/variant/basis.hpp>
#include <godot_cpp/variant/packed_color_array.hpp>
#include <godot_cpp/variant/packed_vector3_array.hpp>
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

void ClioMotionBody::release() {
	for (void **room : { &mem, &falls_room, &wings_room }) {
		if (*room) {
			memfree(*room);
			*room = nullptr;
		}
	}
	things.clear();
	wet.clear();
}

ClioMotionBody::~ClioMotionBody() {
	release();
}

String ClioMotionBody::version() {
	return String(cm_version());
}

bool ClioMotionBody::setup(const String &character) {
	release();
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
void ClioMotionBody::set_height(double metres) { input[74] = metres > 0 ? 1 : 0; input[75] = metres; }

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

// people: 0 anybody, 1 a man, 2 a woman, 3 a trained man, 4 a trained woman; much: how much of it (to 1.5)
void ClioMotionBody::manner(int who, double much) {
	ERR_FAIL_NULL(mem);
	cm_body_manner(mem, who, much, nullptr);
}

// how much of what is carried is felt (0..1); in kg what somebody weighs (0: 75), a pack on the back, armour on the body
void ClioMotionBody::weight(double felt, double mass, double back, double armour) {
	ERR_FAIL_NULL(mem);
	cm_body_weight(mem, felt, mass, back, armour);
}

// how much of the breaks in the movement are taken out of the pose (0..1): an offset that wears off, nothing comes late
void ClioMotionBody::ease(double amount) {
	ERR_FAIL_NULL(mem);
	cm_body_ease(mem, amount);
}

// how far the muzzle points down while there is nothing to aim at (0..1)
void ClioMotionBody::low(double amount) {
	ERR_FAIL_NULL(mem);
	cm_body_low(mem, amount);
}

// what the crates picked up from now on weigh, in kg (0: as a parcel of their size does)
void ClioMotionBody::parcel(double mass) {
	ERR_FAIL_NULL(mem);
	cm_body_parcel(mem, mass);
}

// The twenty-six numbers of a thing as it is held (0 rifle, 1 pistol, 2 sword, 3 shield, 4 case, 5 trolley, 6 chaingun,
// 7 chaingun at the side, 8 shotgun, 9 launcher, 10 flamer): c/clio_motion.h, cm_held.
PackedFloat64Array ClioMotionBody::thing_now(int kind) const {
	PackedFloat64Array out;
	ERR_FAIL_NULL_V(mem, out);
	out.resize(CM_NTHING);
	cm_body_thing_now(mem, kind, out.ptrw());
	return out;
}

// A thing of one's own in its place; no numbers: the built-in one again.
bool ClioMotionBody::hold(int kind, const PackedFloat64Array &numbers) {
	ERR_FAIL_NULL_V(mem, false);
	ERR_FAIL_COND_V_MSG(numbers.size() != 0 && numbers.size() != CM_NTHING, false, "a thing has twenty-six numbers");
	return cm_body_thing(mem, kind, numbers.size() ? numbers.ptr() : nullptr) != 0;
}

// What a gun for the shoulder needs besides, after hold(): how high on its rear end the middle of the butt plate is, how high above the bore the
// line of sight runs, the nearest place along it for the other hand, seconds to load one round (0: by magazines). NAN leaves one as it is.
bool ClioMotionBody::shoulder(int kind, double butt, double eye, double near_hand, double each) {
	ERR_FAIL_NULL_V(mem, false);
	const double v[4] = { butt, eye, near_hand, each };
	return cm_body_thing_hold(mem, kind, v) != 0;
}

// Where the shots come out of a gun, after hold(): one place for each barrel (at most eight; none: at its end), x along it from its rear end, y up, z to
// the right; and how many go off together with one shot (1: they take turns). js/thing.js finds them on a model.
bool ClioMotionBody::barrels(int kind, PackedVector3Array places, int together) {
	ERR_FAIL_NULL_V(mem, false);
	ERR_FAIL_COND_V_MSG(places.size() > 8, false, "eight barrels are the most");
	double v[24];
	for (int i = 0; i < places.size(); i++) {
		v[3 * i] = places[i].x;
		v[3 * i + 1] = places[i].y;
		v[3 * i + 2] = places[i].z;
	}
	return cm_body_thing_bores(mem, kind, int(places.size()), v, together) != 0;
}

// And where that is now, for a flash: the ends of the barrels the last shot went through, or of every one, of the i-th thing in the hands.
PackedVector3Array ClioMotionBody::muzzles(int i, bool all) const {
	PackedVector3Array out;
	ERR_FAIL_NULL_V(mem, out);
	double v[24];
	int n = cm_body_muzzles(mem, i, all ? 1 : 0, v);
	for (int k = 0; k < n; k++) {
		out.push_back(to_godot(v[3 * k], v[3 * k + 1], v[3 * k + 2]));
	}
	return out;
}

// How the blows with a blade are done from now on: pace (1: as fast as people are), and whether he goes on from where one took him instead of
// stepping back.
void ClioMotionBody::blows(double pace, bool goes_on) {
	ERR_FAIL_NULL(mem);
	cm_body_blows(mem, pace, goes_on ? 1 : 0);
}

// One blow with the blade (1 a slash, 2 a chop, 3 a thrust, 4 a backhand, 5 from below with both hands on the hilt, 6 out of the scabbard: a katana
// that is put away, with set_armed(true) in the same step), straight ahead.
void ClioMotionBody::swing(int kind) {
	ERR_FAIL_NULL(mem);
	cm_body_strike_at(mem, nullptr);
	input[54] = kind;
}

// How a sword is held with both hands between blows, until it is said anew: 0 before him, and lower when he has stood for a while, 1 middle, 2 high,
// 3 beside the head, 4 low; 5: a tool is carried on the shoulder.
void ClioMotionBody::hold_sword(int stance) {
	ERR_FAIL_NULL(mem);
	cm_body_stance(mem, stance);
}

// How far a blade is drawn: 0 at home, from 0.24 on it slides, from 0.7 on its point is free, 1 in the hand (or both). set_armed draws it and puts it away.
double ClioMotionBody::drawn() const {
	ERR_FAIL_NULL_V(mem, 0);
	return cm_body_drawn(mem);
}

// What it is drawn from (empty: nothing): kind (whose it is), at (its mouth), end, dir, up (the side the blade's back is on), held (how much the left
// hand has it). A model on the rig has it as the bone Scabbard.
Dictionary ClioMotionBody::scabbard() const {
	Dictionary d;
	ERR_FAIL_NULL_V(mem, d);
	double v[14];
	if (cm_body_scabbard(mem, v)) {
		d["kind"] = int(v[0]);
		d["at"] = to_godot(v[1], v[2], v[3]);
		d["dir"] = to_godot(v[4], v[5], v[6]);
		d["up"] = to_godot(v[7], v[8], v[9]);
		d["end"] = to_godot(v[10], v[11], v[12]);
		d["held"] = v[13];
	}
	return d;
}

// How far from him a slash with that kit lands, without the step (metres).
double ClioMotionBody::reach_of(int kit) const {
	ERR_FAIL_NULL_V(mem, 0);
	return cm_body_reach_of(mem, kit);
}

// Work with the tool in his hands (set_kit: 15 a hammer, 16 an axe, 17 a pickaxe, 18 a shovel; for everybody), from now until stop_work, as long as he stands: at
// something before him.
void ClioMotionBody::work() {
	ERR_FAIL_NULL(mem);
	double w[19] = { 1 };
	cm_body_work(mem, w);
}

// Or where he is told. what: at, into (which way the tool goes into it; down, if it is not given), rate (blows in a second), deep (how deep it goes in, m), hold (where his other
// hand holds what the hammer hits), to (where he throws what he digs up).
void ClioMotionBody::work_at(const Dictionary &what) {
	ERR_FAIL_NULL(mem);
	ERR_FAIL_COND_MSG(!what.has("at"), "work_at: at is missing");
	double w[19] = { 2 };
	auto put = [&](int i, const char *key, bool told) {
		if (what.has(key)) {
			Vector3 p = what[key];
			if (told) {
				w[i - 1] = 1;
			}
			w[i] = lib_x(p);
			w[i + 1] = p.y;
			w[i + 2] = lib_z(p);
		}
	};
	put(1, "at", false);
	put(5, "into", true);
	put(10, "hold", true);
	put(16, "to", true);
	w[8] = what.get("rate", 0.0);
	if (what.has("deep")) {
		w[13] = 1;
		w[14] = what["deep"];
	}
	cm_body_work(mem, w);
}

void ClioMotionBody::stop_work() {
	ERR_FAIL_NULL(mem);
	cm_body_work(mem, nullptr);
}

// Where to stand for a piece of work with that tool: at and yaw, as place takes them, and far, how far off that is (empty: that is no tool). ground: how high the floor is there.
Dictionary ClioMotionBody::stand_for(int kit, const Vector3 &at, const Vector3 &into, double ground) const {
	Dictionary d;
	ERR_FAIL_NULL_V(mem, d);
	const double p[3] = { lib_x(at), at.y, lib_z(at) }, i[3] = { lib_x(into), into.y, lib_z(into) };
	double v[3];
	double far_off = cm_body_work_from(mem, kit, p, into == Vector3() ? nullptr : i, -1, 0, ground, v);
	if (far_off >= 0) {
		d["at"] = to_godot(v[0], ground, v[1]);
		d["yaw"] = -v[2];
		d["far"] = far_off;
	}
	return d;
}

// What the tool did in the last step (empty: nothing): kind (1 it starts down, 2 it hits, 3 it goes into the ground, 4 it comes up, 5 what is on it is thrown), tool, n, at, way (a throw: how
// fast, m/s), speed (of the tool, m/s), mass (of what goes so fast, kg); for a throw to and falls (in how many seconds it is there).
Dictionary ClioMotionBody::worked() const {
	Dictionary d;
	ERR_FAIL_NULL_V(mem, d);
	double v[15];
	if (cm_body_worked(mem, v)) {
		d["kind"] = int(v[0]);
		d["tool"] = int(v[1]);
		d["n"] = int(v[2]);
		d["at"] = to_godot(v[3], v[4], v[5]);
		d["way"] = to_godot(v[6], v[7], v[8]);
		d["speed"] = v[9];
		d["mass"] = v[10];
		if (int(v[0]) == CM_WORK_THROW) {
			d["to"] = to_godot(v[11], v[12], v[13]);
			d["falls"] = v[14];
		}
	}
	return d;
}

// Two who fight. A blow at a point.
void ClioMotionBody::strike(int kind, const Vector3 &at) {
	ERR_FAIL_NULL(mem);
	const double p[3] = { lib_x(at), at.y, lib_z(at) };
	cm_body_strike_at(mem, p);
	input[54] = kind;
}

static void to_lib(double *v, const Vector3 &p) {
	v[0] = lib_x(p);
	v[1] = p.y;
	v[2] = lib_z(p);
}

// His blade can meet the other one as he stands now: call it before every step (null: nobody). from: how the other one's space lies in this one's, if
// their nodes are not in the same place: this_node.global_transform.affine_inverse() * the_other.global_transform.
void ClioMotionBody::near_body(const Ref<ClioMotionBody> &other, int who, const Transform3D &from) {
	ERR_FAIL_NULL(mem);
	double v[10 * CM_MAX_RODS];
	int n = other.is_valid() && other->mem ? cm_body_shapes(other->mem, who, v, CM_MAX_RODS) : 0;
	for (int i = 0; i < n; i++) {
		for (int e = 0; e < 6; e += 3) {
			double *q = v + 10 * i + e;
			to_lib(q, from.xform(to_godot(q[0], q[1], q[2])));
		}
	}
	cm_body_near(mem, n, v);
}

// Or anything else, until it is told otherwise: a dictionary for each rounded rod, with a and b (its ends), r (how thick), and if you like give (how much it
// gives way: 0 hard, 1 the blade goes through), what (1 head, 2 trunk, 3 arm, 4 leg, 5 shield, 6 sword, 7 a thing), who (a number of yours).
void ClioMotionBody::near_rods(Array rods) {
	ERR_FAIL_NULL(mem);
	std::vector<double> v(10 * rods.size() + 1);
	for (int i = 0; i < rods.size(); i++) {
		Dictionary d = rods[i];
		to_lib(&v[10 * i], d.get("a", Vector3()));
		to_lib(&v[10 * i + 3], d.get("b", d.get("a", Vector3())));
		v[10 * i + 6] = d.get("r", 0.02);
		v[10 * i + 7] = d.get("give", -1.0);
		v[10 * i + 8] = d.get("what", 7);
		v[10 * i + 9] = d.get("who", 0);
	}
	cm_body_near(mem, int(rods.size()), v.data());
}

// This body as a blade meets it, as near_rods takes it.
Array ClioMotionBody::shapes(int who) const {
	Array out;
	ERR_FAIL_NULL_V(mem, out);
	double v[10 * CM_MAX_RODS];
	int n = cm_body_shapes(mem, who, v, CM_MAX_RODS);
	for (int i = 0; i < n; i++) {
		const double *q = v + 10 * i;
		Dictionary d;
		d["a"] = to_godot(q[0], q[1], q[2]);
		d["b"] = to_godot(q[3], q[4], q[5]);
		d["r"] = q[6];
		d["what"] = int(q[8]);
		d["who"] = int(q[9]);
		out.push_back(d);
	}
	return out;
}

// What the blade met in the last step (empty: nothing): kind (of the blow), what, who, at, dir, speed (m/s), push (N s, a vector), give.
Dictionary ClioMotionBody::met() const {
	Dictionary d;
	ERR_FAIL_NULL_V(mem, d);
	double m[12];
	if (cm_body_met(mem, m)) {
		d["kind"] = int(m[0]);
		d["what"] = int(m[1]);
		d["who"] = int(m[2]);
		d["at"] = to_godot(m[3], m[4], m[5]);
		d["dir"] = to_godot(m[6], m[7], m[8]);
		d["speed"] = m[9];
		d["push"] = to_godot(m[6], m[7], m[8]) * m[10];
		d["give"] = m[11];
	}
	return d;
}

// In how many seconds his blow lands that is on its way (0: there is none).
double ClioMotionBody::coming() const {
	ERR_FAIL_NULL_V(mem, 0);
	double c[9];
	return cm_body_coming(mem, c);
}

// Ward off the other one's blow that is on its way: call it before every step for as long as he should (by: 0 as it comes, 1 with the shield, 2 with the
// blade). false: there is none any more; he goes on warding where the last one came until stop_parry.
bool ClioMotionBody::parry(const Ref<ClioMotionBody> &other, int by, const Transform3D &from) {
	ERR_FAIL_NULL_V(mem, false);
	double c[9];
	if (!other.is_valid() || !other->mem || !(cm_body_coming(other->mem, c) > 0)) {
		return false;
	}
	to_lib(c, from.xform(to_godot(c[0], c[1], c[2])));
	to_lib(c + 3, from.basis.xform(to_godot(c[3], c[4], c[5])));
	to_lib(c + 6, from.basis.xform(to_godot(c[6], c[7], c[8])));
	cm_body_parry(mem, c, by);
	return true;
}

void ClioMotionBody::stop_parry() {
	ERR_FAIL_NULL(mem);
	cm_body_parry(mem, nullptr, 0);
}

// He is struck: what of him (as met gives it: 5 the shield, 6 the blade), by which push, and how much of it he feels.
void ClioMotionBody::struck(int on, const Vector3 &push, double much) {
	ERR_FAIL_NULL(mem);
	hit(push * much);
	cm_body_hit_on(mem, on == CM_ROD_SHIELD ? 1 : on == CM_ROD_SWORD ? 2 : 0);
}

// What is in the hands now: a dictionary each, with kind, at (its rear end), dir (the way it points), up, work (how far back a fore-end that is
// worked is, metres), load (the other hand has a round for it), flash, stow (how much it is put away). In Godot's axes.
Array ClioMotionBody::props() const {
	Array out;
	ERR_FAIL_NULL_V(mem, out);
	double v[14 * CM_MAX_PROPS];
	int n = cm_body_props(mem, v, CM_MAX_PROPS);
	for (int i = 0; i < n; i++) {
		const double *q = v + 14 * i;
		Dictionary d;
		d["kind"] = int(q[0]);
		d["at"] = to_godot(q[1], q[2], q[3]);
		d["dir"] = to_godot(q[4], q[5], q[6]);
		d["up"] = to_godot(q[7], q[8], q[9]);
		d["work"] = q[10];
		d["load"] = q[11] > 0;
		d["flash"] = q[12];
		d["stow"] = q[13];
		out.push_back(d);
	}
	return out;
}

void ClioMotionBody::dart() {
	ERR_FAIL_NULL(mem);
	cm_body_dart(mem);
}

// c/clio_motion.h, cm_body_call: 1 dive in, 2 out of the water, 3 take off, 4 land, 9 stand up, 11 dismount ...
// (the arguments in the library's own axes).
bool ClioMotionBody::call_mode(int call, const PackedFloat64Array &args) {
	ERR_FAIL_NULL_V(mem, false);
	double a[16] = { 0 };
	for (int i = 0; i < 16 && i < args.size(); i++) {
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

// People who fall need room for it (about a third of a megabyte), made the first time it is asked for.
void ClioMotionBody::need_falls() {
	if (!falls_room) {
		falls_room = memalloc(cm_body_falls_size());
		cm_body_give_falls(mem, falls_room);
	}
}

// A push in newton-seconds: for a person of 75 kg some 60 a shove in a crowd, 120 a real one, 250 a tackle, 500 a car;
// where it lands: 0 the chest, 1 the head, 2 the hips, 3 the knees.  0 nothing, 1 he sways, 2 steps, 3 staggers, 4 falls.
int ClioMotionBody::knock(const Vector3 &push, int where, bool knocked_out) {
	ERR_FAIL_NULL_V(mem, 0);
	need_falls();
	const double a[13] = { lib_x(push), push.y, lib_z(push), double(where), knocked_out ? 1.0 : 0.0, 0, steady, up_after, 0, 0, 0, 1, 1 };
	int r = cm_body_call(mem, 20, a);
	return r > 0 ? r : 0;
}

bool ClioMotionBody::get_up() {
	ERR_FAIL_NULL_V(mem, false);
	const double a[5] = { 0, 0, 0, 1, 1 };
	return cm_body_call(mem, 21, a) > 0;
}

// heed: how often he sees what lies there, and how careful he is where it is slippery (0..1); how steady: 1 as people
// are; get_up_after: seconds he lies still before he gets up again (below 0: he stays down).
void ClioMotionBody::minds(double heed, double how_steady, double get_up_after) {
	ERR_FAIL_NULL(mem);
	steady = how_steady;
	up_after = get_up_after;
	cm_body_minds(mem, heed, how_steady, get_up_after, 0, 1.0, 1);
}

// A box that lies about: its middle (its height is the ground's there), its size as a BoxShape3D has it, its yaw.
void ClioMotionBody::add_thing(const Vector3 &at, const Vector3 &size, double yaw) {
	ERR_FAIL_NULL(mem);
	need_falls();
	const double t[6] = { lib_x(at), lib_z(at), size.z, size.y, size.x, -yaw };
	things.insert(things.end(), t, t + 6);
	cm_body_things(mem, int(things.size() / 6), things.data());
}

void ClioMotionBody::clear_things() {
	ERR_FAIL_NULL(mem);
	things.clear();
	cm_body_things(mem, 0, nullptr);
}

// A round place where the floor holds less: 0.25 wet tiles, 0.12 oil, 0.05 ice (it is 0.7 elsewhere).
void ClioMotionBody::add_slippery(const Vector3 &at, double radius, double hold) {
	ERR_FAIL_NULL(mem);
	need_falls();
	const double w[4] = { lib_x(at), lib_z(at), radius, hold };
	wet.insert(wet.end(), w, w + 4);
	cm_body_floor(mem, int(wet.size() / 4), wet.data());
}

void ClioMotionBody::clear_slippery() {
	ERR_FAIL_NULL(mem);
	wet.clear();
	cm_body_floor(mem, 0, nullptr);
}

// A model thicker than the stand-in: how far its chest reaches to the front and to the sides, its hips to the side, how
// thick a forearm is, how high the shoulders stand (metres): how it holds things.
void ClioMotionBody::build(double chest_front, double chest_side, double hip_side, double forearm, double shoulders) {
	ERR_FAIL_NULL(mem);
	const double b[5] = { chest_front, chest_side, hip_side, forearm, shoulders };
	cm_body_bulk(mem, b);
}

// Where such a model's head is, for aiming: how far in front the hollow of the right shoulder is (below -1: not known); where the neck begins (x ahead,
// y up from the point between the shoulders) and in z how long it is; where a line of sight passes the head, from its joint (x ahead, y up, z right).
void ClioMotionBody::head(double pocket, const Vector3 &nape, const Vector3 &face) {
	ERR_FAIL_NULL(mem);
	const double v[7] = { pocket, nape.x, nape.y, nape.z, face.x, face.y, face.z };
	cm_body_head(mem, v);
}

int ClioMotionBody::dropped() const {
	ERR_FAIL_NULL_V(mem, 0);
	return cm_body_lost(mem);
}

// What happened in the last step, eleven numbers for each: the event (as events() counts them, plus one), leg, part of the
// body, kind, how hard (m/s), share of the weight, over, the place (x, y, z, Godot's), last.  For sound and dust.
PackedFloat64Array ClioMotionBody::happened() const {
	PackedFloat64Array out;
	ERR_FAIL_NULL_V(mem, out);
	double e[11 * CM_MAX_EVENTS];
	int n = cm_body_happened(mem, e, CM_MAX_EVENTS);
	out.resize(11 * n);
	for (int i = 0; i < n; i++) {
		const double *q = e + 11 * i;
		Vector3 p = to_godot(q[7], q[8], q[9]);
		for (int k = 0; k < 11; k++) {
			out[11 * i + k] = k == 7 ? p.x : k == 8 ? p.y : k == 9 ? p.z : q[k];
		}
	}
	return out;
}

// Wings for a person, or in place of the dragon's own: 0 none, 1 a bat's, 2 a dragon's, 3 feathers; span in metres (0: as fits).
bool ClioMotionBody::wear(int wings, double span) {
	ERR_FAIL_NULL_V(mem, false);
	if (!wings_room) {
		wings_room = memalloc(cm_body_wings_size());
		cm_body_give_wings(mem, wings_room);
	}
	const double a[2] = { double(wings), span };
	return cm_body_call(mem, 22, a) == 1;
}

bool ClioMotionBody::take_off() {
	ERR_FAIL_NULL_V(mem, false);
	return cm_body_call(mem, 23, nullptr) == 1;
}

bool ClioMotionBody::come_down() {
	ERR_FAIL_NULL_V(mem, false);
	return cm_body_call(mem, 24, nullptr) == 1;
}

// A wing (0 the right, 1 the left) as it is now, for ArrayMesh.add_surface_from_arrays; empty if none is worn.  Its
// colours are the corners' (vertex_color_use_as_albedo), and it is seen from both sides (cull_mode disabled).
Array ClioMotionBody::wing(int side) {
	Array out;
	ERR_FAIL_NULL_V(mem, out);
	int c[4];
	if (!cm_body_wing_counts(mem, c)) {
		return out;
	}
	static const double frame[12] = { 0, 0, -1, 0, 1, 0, 1, 0, 0, 0, 0, 0 };      // the library's axes to Godot's
	const size_t many = size_t(c[0]) * 3;
	std::vector<float> p(many), n(many), rgb(many);
	std::vector<int> ix;
	ix.resize(size_t(c[1]));
	cm_body_wing_look(mem, ix.data(), rgb.data());
	cm_body_wing(mem, side, frame, p.data(), n.data(), nullptr);
	PackedVector3Array vertices, normals;
	PackedColorArray colors;
	PackedInt32Array index;
	vertices.resize(c[0]);
	normals.resize(c[0]);
	colors.resize(c[0]);
	index.resize(c[1]);
	for (int i = 0; i < c[0]; i++) {
		const size_t k = size_t(i) * 3;
		vertices[i] = Vector3(p[k], p[k + 1], p[k + 2]);
		normals[i] = Vector3(n[k], n[k + 1], n[k + 2]);
		colors[i] = Color(rgb[k], rgb[k + 1], rgb[k + 2]).linear_to_srgb();
	}
	for (int i = 0; i < c[1]; i++) {
		index[i] = ix[size_t(i)];
	}
	out.resize(13);                      // Mesh.ARRAY_MAX
	out[0] = vertices;                   // ARRAY_VERTEX, ARRAY_NORMAL, ARRAY_COLOR, ARRAY_INDEX
	out[1] = normals;
	out[3] = colors;
	out[12] = index;
	return out;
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
	ClassDB::bind_method(D_METHOD("manner", "who", "much"), &ClioMotionBody::manner, DEFVAL(1.0));
	ClassDB::bind_method(D_METHOD("weight", "felt", "mass", "back", "armour"), &ClioMotionBody::weight, DEFVAL(0.0), DEFVAL(0.0), DEFVAL(0.0));
	ClassDB::bind_method(D_METHOD("ease", "amount"), &ClioMotionBody::ease);
	ClassDB::bind_method(D_METHOD("low", "amount"), &ClioMotionBody::low);
	ClassDB::bind_method(D_METHOD("parcel", "mass"), &ClioMotionBody::parcel);
	ClassDB::bind_method(D_METHOD("thing_now", "kind"), &ClioMotionBody::thing_now);
	ClassDB::bind_method(D_METHOD("hold", "kind", "numbers"), &ClioMotionBody::hold, DEFVAL(PackedFloat64Array()));
	ClassDB::bind_method(D_METHOD("shoulder", "kind", "butt", "eye", "near_hand", "each"), &ClioMotionBody::shoulder);
	ClassDB::bind_method(D_METHOD("props"), &ClioMotionBody::props);
	ClassDB::bind_method(D_METHOD("barrels", "kind", "places", "together"), &ClioMotionBody::barrels, DEFVAL(1));
	ClassDB::bind_method(D_METHOD("muzzles", "i", "all"), &ClioMotionBody::muzzles, DEFVAL(0), DEFVAL(false));
	ClassDB::bind_method(D_METHOD("blows", "pace", "goes_on"), &ClioMotionBody::blows, DEFVAL(1.0), DEFVAL(false));
	ClassDB::bind_method(D_METHOD("swing", "kind"), &ClioMotionBody::swing);
	ClassDB::bind_method(D_METHOD("strike", "kind", "at"), &ClioMotionBody::strike);
	ClassDB::bind_method(D_METHOD("hold_sword", "stance"), &ClioMotionBody::hold_sword);
	ClassDB::bind_method(D_METHOD("drawn"), &ClioMotionBody::drawn);
	ClassDB::bind_method(D_METHOD("scabbard"), &ClioMotionBody::scabbard);
	ClassDB::bind_method(D_METHOD("reach_of", "kit"), &ClioMotionBody::reach_of);
	ClassDB::bind_method(D_METHOD("work"), &ClioMotionBody::work);
	ClassDB::bind_method(D_METHOD("work_at", "what"), &ClioMotionBody::work_at);
	ClassDB::bind_method(D_METHOD("stop_work"), &ClioMotionBody::stop_work);
	ClassDB::bind_method(D_METHOD("stand_for", "kit", "at", "into", "ground"), &ClioMotionBody::stand_for, DEFVAL(Vector3()), DEFVAL(0.0));
	ClassDB::bind_method(D_METHOD("worked"), &ClioMotionBody::worked);
	ClassDB::bind_method(D_METHOD("near_body", "other", "who", "from"), &ClioMotionBody::near_body, DEFVAL(1), DEFVAL(Transform3D()));
	ClassDB::bind_method(D_METHOD("near_rods", "rods"), &ClioMotionBody::near_rods);
	ClassDB::bind_method(D_METHOD("shapes", "who"), &ClioMotionBody::shapes, DEFVAL(0));
	ClassDB::bind_method(D_METHOD("met"), &ClioMotionBody::met);
	ClassDB::bind_method(D_METHOD("coming"), &ClioMotionBody::coming);
	ClassDB::bind_method(D_METHOD("parry", "other", "by", "from"), &ClioMotionBody::parry, DEFVAL(0), DEFVAL(Transform3D()));
	ClassDB::bind_method(D_METHOD("stop_parry"), &ClioMotionBody::stop_parry);
	ClassDB::bind_method(D_METHOD("struck", "on", "push", "much"), &ClioMotionBody::struck, DEFVAL(0.085));
	ClassDB::bind_method(D_METHOD("head", "pocket", "nape", "face"), &ClioMotionBody::head);
	ClassDB::bind_method(D_METHOD("call_mode", "call", "args"), &ClioMotionBody::call_mode, DEFVAL(PackedFloat64Array()));
	ClassDB::bind_method(D_METHOD("ride", "mount_body"), &ClioMotionBody::ride);
	ClassDB::bind_method(D_METHOD("set_height", "metres"), &ClioMotionBody::set_height);
	ClassDB::bind_method(D_METHOD("knock", "push", "where", "knocked_out"), &ClioMotionBody::knock, DEFVAL(0), DEFVAL(false));
	ClassDB::bind_method(D_METHOD("get_up"), &ClioMotionBody::get_up);
	ClassDB::bind_method(D_METHOD("minds", "heed", "how_steady", "get_up_after"), &ClioMotionBody::minds, DEFVAL(1.0), DEFVAL(1.2));
	ClassDB::bind_method(D_METHOD("add_thing", "at", "size", "yaw"), &ClioMotionBody::add_thing, DEFVAL(0.0));
	ClassDB::bind_method(D_METHOD("clear_things"), &ClioMotionBody::clear_things);
	ClassDB::bind_method(D_METHOD("add_slippery", "at", "radius", "hold"), &ClioMotionBody::add_slippery);
	ClassDB::bind_method(D_METHOD("clear_slippery"), &ClioMotionBody::clear_slippery);
	ClassDB::bind_method(D_METHOD("build", "chest_front", "chest_side", "hip_side", "forearm", "shoulders"), &ClioMotionBody::build, DEFVAL(0.0), DEFVAL(0.0), DEFVAL(0.0));
	ClassDB::bind_method(D_METHOD("dropped"), &ClioMotionBody::dropped);
	ClassDB::bind_method(D_METHOD("happened"), &ClioMotionBody::happened);
	ClassDB::bind_method(D_METHOD("wear", "wings", "span"), &ClioMotionBody::wear, DEFVAL(0.0));
	ClassDB::bind_method(D_METHOD("take_off"), &ClioMotionBody::take_off);
	ClassDB::bind_method(D_METHOD("come_down"), &ClioMotionBody::come_down);
	ClassDB::bind_method(D_METHOD("wing", "side"), &ClioMotionBody::wing);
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
