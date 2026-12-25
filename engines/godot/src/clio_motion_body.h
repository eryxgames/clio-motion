// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
//
// CLIo Motion for Godot: one class, ClioMotionBody, over the C library (c/), which is compiled into this extension.
// Everything it takes and gives is in Godot's terms: metres, Y up, a model imported from templates/3d as it comes in
// (the library's forward is Godot's +Z, as glTF has it), and yaw as a turn about Y. The library's world is the space
// of whatever node carries the skeleton: put that node somewhere and the whole motion is there.
#pragma once

#include <godot_cpp/classes/ref_counted.hpp>
#include <godot_cpp/classes/skeleton3d.hpp>
#include <godot_cpp/variant/array.hpp>
#include <godot_cpp/variant/dictionary.hpp>
#include <godot_cpp/variant/packed_float64_array.hpp>
#include <godot_cpp/variant/packed_int32_array.hpp>
#include <godot_cpp/variant/string.hpp>
#include <godot_cpp/variant/transform3d.hpp>
#include <godot_cpp/variant/vector3.hpp>

#include <vector>

namespace godot {

class ClioMotionBody : public RefCounted {
	GDCLASS(ClioMotionBody, RefCounted)

	void *mem = nullptr;
	void *falls_room = nullptr, *wings_room = nullptr;      // made when falls or wings are first asked for
	std::vector<double> things, wet;
	double up_after = 1.2, steady = 1.0;
	std::vector<double> grid;            // a ground given as a grid: the library does not copy it
	std::vector<int> bone_of;            // the skeleton's bone for each joint of the rig
	String mapped_rig;
	uint64_t mapped_skeleton = 0;
	double input[82] = { 0 };
	Ref<ClioMotionBody> mount;

	bool map_bones(Skeleton3D *skeleton, int joints);
	void need_falls();
	void release();

protected:
	static void _bind_methods();

public:
	ClioMotionBody();
	~ClioMotionBody();

	static String version();
	bool setup(const String &character);
	bool is_ready() const { return mem != nullptr; }

	// the ground and the water (x and z here are Godot's)
	void ground_flat();
	bool ground_grid(const Vector3 &corner, double cell, int along_x, int along_z, const PackedFloat64Array &heights);
	void water(double level);
	void no_water();
	void reset();
	void place(const Vector3 &at, double yaw);

	// the inputs of the next step
	void set_input(int index, double value);
	double get_input(int index) const;
	void set_speed(double metres_a_second);
	void set_steer(double steer);
	void set_travel(double yaw_from_facing);
	void face(double yaw);
	void face_freely();
	void aim_at(const Vector3 &point);
	void aim_nowhere();
	void set_armed(bool armed);
	void set_fire(bool fire);
	void set_kit(int kit);
	void jump(double part);
	void hit(const Vector3 &impulse);
	void die(const Vector3 &impulse);
	void bite();
	void set_height(double metres);
	void take(const Vector3 &at, int item, int hand);
	void put(const Vector3 &at);
	void dive(double metres);
	void dart();
	void life(double amount, int seed);
	void look_at(const Vector3 &point);
	void look_anywhere();

	// how somebody goes about walking, what weight does to him, and a thing of one's own in his hands
	void manner(int who, double much);
	void weight(double felt, double mass, double back, double armour);
	void ease(double amount);
	void low(double amount);
	void parcel(double mass);
	PackedFloat64Array thing_now(int kind) const;
	bool hold(int kind, const PackedFloat64Array &numbers);
	bool shoulder(int kind, double butt, double eye, double near_hand, double each);
	Array props() const;
	bool barrels(int kind, PackedVector3Array places, int together);
	PackedVector3Array muzzles(int i, bool all) const;
	void blows(double pace, bool goes_on);
	void swing(int kind);
	void hold_sword(int stance);
	double drawn() const;
	Dictionary scabbard() const;
	double reach_of(int kit) const;
	void work();
	void work_at(const Dictionary &what);
	void stop_work();
	Dictionary stand_for(int kit, const Vector3 &at, const Vector3 &into, double ground) const;
	Dictionary worked() const;
	void strike(int kind, const Vector3 &at);
	void near_body(const Ref<ClioMotionBody> &other, int who, const Transform3D &from);
	void near_rods(Array rods);
	Array shapes(int who) const;
	Dictionary met() const;
	double coming() const;
	bool parry(const Ref<ClioMotionBody> &other, int by, const Transform3D &from);
	void stop_parry();
	void struck(int on, const Vector3 &push, double much);
	void head(double pocket, const Vector3 &nape, const Vector3 &face);

	bool call_mode(int call, const PackedFloat64Array &args);
	bool ride(const Ref<ClioMotionBody> &mount_body);

	// people: knocked down by a force and up again, over what lies about, on wings
	int knock(const Vector3 &push, int where, bool knocked_out);
	bool get_up();
	void minds(double heed, double how_steady, double get_up_after);
	void add_thing(const Vector3 &at, const Vector3 &size, double yaw);
	void clear_things();
	void add_slippery(const Vector3 &at, double radius, double hold);
	void clear_slippery();
	void build(double chest_front, double chest_side, double hip_side, double forearm, double shoulders);
	int dropped() const;
	PackedFloat64Array happened() const;
	bool wear(int wings, double span);
	bool take_off();
	bool come_down();
	Array wing(int side);

	bool step(double seconds);

	// what came of it
	Vector3 get_position() const;
	double get_yaw() const;
	double get_speed() const;
	int get_mode() const;
	bool is_at_rest() const;
	PackedInt32Array events();
	String rig_name();
	int joint_count();
	String joint_name(int joint);
	int joint_parent(int joint);
	Transform3D joint_move(int joint);
	Vector3 joint_position(int joint);
	PackedFloat64Array capsules();
	int pose(Skeleton3D *skeleton);
};

} // namespace godot
