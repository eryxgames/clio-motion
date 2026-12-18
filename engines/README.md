# CLIo Motion in a 3D engine

Three ways in, from the least to the most the engine has to do:

| Way | What the engine gets | Needs | Live aim, ground, water |
|---|---|---|---|
| Baked clips | a `.glb` with the model, its skeleton and every clip (`node tools/gaitbake.js <character>`, or `--model your.glb` for a model of your own) | nothing: the engine's own importer and player | no: what was recorded |
| The Python package | the library itself, stepped every frame | Python in the tool (Blender) | yes |
| The C library | the same, as `clio_motion.dll` / `.so` / `.dylib` behind a flat interface | a binding: Python (`clio_motion.native`), C# (`engines/csharp`), C or C++ directly | yes |

Whichever way, the model is built on a rig of `templates/3d` (or is its stand-in), and a pose reaches it as one
matrix a joint: `world = move * rest`, in glTF's axes.

## What is tested, and where

| | Test | Run here | Result |
|---|---|---|---|
| Blender, the add-on (import a rig, bind, check, export; clips put on the export and played back) | `python tools/blender/test_addon.py` | Blender 5.3.1 as a Python module | 149 checks pass; bones within 1.8 mm of the rig's joints in every clip |
| Blender, live: four test scenes | `python tools/blender/test_scenes.py --render` | the same | all pass (below) |
| C#: every recorded run through the binding | `dotnet run --project engines/csharp/test -- spec` | .NET 8 on Linux | 149 runs, 2,276 skeletons, 0 wrong (2.3e-9) |
| Godot | `tools/godot/check_cutout.gd` (2D cutouts only) | not run: no Godot here | |
| Unity, Unreal | none yet | not run | |

Nothing in this folder has been run inside Unity, Godot or Unreal. The C# binding is checked as far as the
library's own numbers; what an engine then does with them (its axes, its importer, its bones) is checked only for
Blender.

## Blender: live, and the test scenes

`tools/blender/clio_motion_live.py` steps a body and poses an armature made by the add-on (or any model built on
the rig), keying the bones if asked:

    import clio_motion_live as live
    body = live.Body(armature, ground=live.ground_from(terrain_object))
    for frame in range(1, 241):
        body.step({"speed": 1.4, "armed": True, "aim": live.from_blender(target.matrix_world.translation)}, 1 / 30)
        body.apply(frame)

`ground_from` makes the library's ground out of any mesh; `add_collision` makes the model a collision body for
Blender's cloth; `body.capsules()` gives the solid parts as capsules.

`tools/blender/test_scenes.py` builds four scenes, measures in Blender what came of them, and saves each as a
`.blend` with the motion keyed (they play with nothing installed). With Blender 5.3.1 and CLIo Motion 0.31.0:

- **parade**: all 25 characters driven live. Blender's bones are within 0.02 mm of the library's joints; 1.7 ms a
  body a frame in Python.
- **aim**: a target going all the way round a soldier at 51 degrees a second, up and down. Measured on the
  weapon's bone in Blender: within 2.2 degrees half the time, 3.0 for nine tenths, 3.4 at worst. Walking one way
  and facing another he fires 31 rounds; the barrel is within 2.9 degrees of the target as each leaves, and the
  recoil then throws it up to 21 degrees off.
- **ground**: eight bodies cross a mesh of hills that is the library's ground. Planted feet do not slide and do
  not sink; no part's axis goes under the mesh, but for the raptor's toes (31 mm).
- **cloth**: a cape, Blender's cloth, pinned at the shoulders, the body's model as the collision body, through
  standing, walking, running and a turn. Without the collision the cape goes 76 mm into the body; with it, 0 mm.

## What the scenes found (for the library)

1. **The body does not turn to what it aims at.** The torso reaches 57 degrees to a side; past that the target
   is let go (74 degrees off at 90, measured). A game has to turn the feet itself, as the aim scene does
   (`heading` when the target is more than 40 degrees off the facing). The library should offer it: an input that
   says "face what you aim at", with the arc inside which only the torso turns.
2. **The aim is exact only near the middle of the arc.** Standing, with a still target (`node tools/aim3d.js`, measured in
   the reference): within 1 degree up to 30 degrees to the side, 2 to 4 degrees at 60. Walking, the weapon sways
   with the step: 1 degree straight ahead, 2 to 6 at 30, 6 to 12 at 60. At 8 m a degree is 14 cm. Fine for a
   picture, not for deciding a hit: a game should take the shot's line from the muzzle to the target, or the
   library should finish the aim exactly (turn the weapon the last degrees about the grip) and say in the pose
   how far off it is. The spider's turret is exact all the way round; the mech's two guns stay parallel to its
   hull and do not converge (7 degrees off a target at 12 m).
3. **Recoil is drawn for a side view.** Up to 21 degrees: in 3D, from behind the shoulder, that is a lot. It
   wants a scale in the style.
4. **A foot's slope is the slope under the body's middle.** On ground that tilts sideways the foot is pitched to
   the centre line's slope, not its own, and it is never rolled to the side: the raptor's long toes show it. The
   landing after a jump reads the ground on the centre line too.
5. **The flat interface has no ground but a level, waves or a grid**, and no joint names: a binding samples the
   engine's terrain into a grid and reads the names from the rig file. Enough for now; a callback could come.

## Cloth and physics: what the library can offer

The library moves a skeleton by rule; cloth, hair and loose things are the engine's. What joins them:

- **The body as a collision body.** The rig's parts are capsules bound to joints (`rig.json`: `parts`, each
  `joint`, `a`, `b`, `r`). In Blender the model itself collides (done, measured above). For Godot and Unity,
  whose cloth and spring bones want simple shapes: a capsule a part, made from the rig file and parented to the
  bone. To do: the two small scripts, and the same cape test.
- **Chains in the library, where there is no cloth.** Tails, tentacles and the sting are already chains with
  follow-through that keep clear of the legs. A coat's skirt, a cape, a scarf, long hair or a plume could be the
  same chains (three to five of them) with a strip of mesh between: no solver, the same in all three languages,
  and it works in 2D. Cheaper and tamer than cloth; less lively.
- **Velocities.** A cloth or a spring bone needs nothing but the bones each frame. A rigid body handed over to
  the engine (a dropped weapon, a ragdoll) needs how fast each joint is moving and turning: to add to the pose.
- **Two ragdolls.** The library's own (in the three languages, the same everywhere, knows water) or the
  engine's: at `die`, hand the engine the pose and the velocities and stop stepping; to stand up, read the
  root's place back and `place` the body there.
- **Being pushed.** `hit` takes an impulse, so anything the engine's physics does to the body can be given
  back to it: a blast, a shove, a body run into.
- **Contacts out.** Planted feet with their place and the moment they land are in the pose and the events:
  footstep sounds, dust, prints, and pinning a foot in the engine's own IK.

## Movement that varies: alive, or a machine

Now: `style` (bounce, stride, arm, lean, step, snap, still) and the idle's small movements. Suggested:

- **A seed for each body.** From one number: stride and cadence a few per cent off the rule, arm swing, how
  upright it stands, a slight difference between left and right, how soon it tires of standing still. A crowd
  then stops marching in step with no work by the game.
- **Stride to stride.** No two strides the same length and time, by a little, and not independently: a slow
  drift, as in a living walker.
- **Machine.** The opposite: every stride the same, no breathing and no shifting of weight (`still` does this
  for the idle), joints that start and stop at a constant rate and do not overshoot, a head that turns in steps,
  a lag behind what is asked that is always the same.
- **State.** Tired, hurt (a limp: one leg's stance shortened), careful, hurried, carrying: each a few numbers of
  the same kind.

These go in the reference first and then into C and Python, with recorded runs, like everything else.

## Next

1. Godot and Unity: a component that poses a skeleton from the C# binding (Godot's .NET build) and a script that
   builds the same four scenes and prints the same measurements, so that one run in the engine says whether it is
   right. For Godot's standard build, a GDExtension over the same flat interface.
2. In the library: facing what is aimed at, an exact aim, a scale for recoil, a foot's own slope and roll.
3. Capsules for cloth in Godot and Unity; a coat or cape as chains.
4. Variation by seed; the machine style.
