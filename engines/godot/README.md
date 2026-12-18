# CLIo Motion for Godot

A GDExtension with one class, `ClioMotionBody`; the C library is compiled into it. See
[`../README.md`](../README.md) for how to build it, run the test scenes and use it in a game.

- `src/`: the extension (C++, godot-cpp).
- `SConstruct`, `build_profile.json`: the build. `godot-cpp` is cloned beside them and not kept in this repository.
- `project/`: a Godot project whose main scene runs the test scenes; the built library goes in `project/bin`.

Built for Windows with MinGW against Godot's 4.3 interface; not yet run in Godot.
