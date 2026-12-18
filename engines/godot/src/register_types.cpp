// SPDX-License-Identifier: Apache-2.0
// Copyright 2026 Daniel Sandner
#include <gdextension_interface.h>

#include <godot_cpp/core/class_db.hpp>
#include <godot_cpp/core/defs.hpp>
#include <godot_cpp/godot.hpp>

#include "clio_motion_body.h"

using namespace godot;

static void initialize_clio_motion(ModuleInitializationLevel p_level) {
	if (p_level != MODULE_INITIALIZATION_LEVEL_SCENE) {
		return;
	}
	GDREGISTER_CLASS(ClioMotionBody);
}

static void uninitialize_clio_motion(ModuleInitializationLevel p_level) {
}

extern "C" {
GDExtensionBool GDE_EXPORT clio_motion_library_init(GDExtensionInterfaceGetProcAddress p_get_proc_address, GDExtensionClassLibraryPtr p_library, GDExtensionInitialization *r_initialization) {
	::godot::GDExtensionBinding::InitObject init_obj(p_get_proc_address, p_library, r_initialization);
	init_obj.register_initializer(initialize_clio_motion);
	init_obj.register_terminator(uninitialize_clio_motion);
	init_obj.set_minimum_library_initialization_level(MODULE_INITIALIZATION_LEVEL_SCENE);
	return init_obj.init();
}
}
