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

| | Test | Run where | Result |
|---|---|---|---|
| Blender, the add-on (import a rig, bind, check, export; clips put on the export and played back) | `python tools/blender/test_addon.py` | Blender 5.3.1 as a Python module | 149 checks pass; bones within 1.8 mm of the rig's joints in every clip |
| Blender, live: six test scenes | `python tools/blender/test_scenes.py --render` | the same | all pass (below) |
| Blender, people on skeletons of their own | `python tools/blender/test_people.py out/figure.glb` | the same | five models over hills: ankles within 0.5 mm, planted feet within 2.4 mm a frame |
| C#: every recorded run through the binding | `dotnet run --project engines/csharp/test -- spec` | .NET 8 on Linux | 208 runs and 20 falls and flights, 0 wrong (4.9e-9) |
| Unity, the package's own arithmetic: its seven test scenes | `dotnet run --project engines/unity/Standin~` | .NET 8 on Linux, with a small stand-in for Unity's vectors, matrices and transforms | all pass |
| Unity itself: the same seven scenes | menu **CLIo Motion > Run the test scenes** | **not run: no Unity here** | |
| Godot, the extension | `scons platform=windows use_mingw=yes` in `engines/godot` | built for Windows against Godot's 4.3 interface | compiles and links |
| Godot itself: seven test scenes | `godot --headless --path engines/godot/project` | **not run: no Godot here** | the script has only been parsed |
| Unreal | none yet | | |

So: in Blender everything was run and measured. For Unity the arithmetic is checked but Unity has not seen the
package. For Godot the extension is checked by the compiler against Godot's own interface, and the test scene's
script has never been run. Both engines' scenes print the same lines as Blender's (`ok` or `FAIL`, with the
numbers), so one run says what is wrong.

## Blender: live, and the test scenes

`tools/blender/clio_motion_live.py` steps a body and poses an armature made by the add-on (or any model built on
the rig), keying the bones if asked:

    import clio_motion_live as live
    body = live.Body(armature, ground=live.ground_from(terrain_object))
    for frame in range(1, 241):
        body.step({"speed": 1.4, "armed": True, "aim": live.from_blender(target.matrix_world.translation)}, 1 / 30)
        body.apply(frame)

Who falls or flies is stepped by the C library (`make -C c shared`, or `c/build.bat`): `live.Fast` in place of `live.Body`.

    who = live.Fast(armature, ground=terrain_object, up=0.8)      # up: again on his feet after so many seconds
    who.things([log, crate]); who.slippery([(ice.location, 1.1, 0.05)])
    who.knock((0, -260, 0))                                       # newton-seconds, in Blender's world
    who.wear("feathers"); who.take_off()                          # the wings are meshes, keyed with the bones

`ground_from` makes the library's ground out of any mesh; `add_collision` makes the model a collision body for
Blender's cloth; `body.capsules()` gives the solid parts as capsules.

`tools/blender/test_scenes.py` builds six scenes, measures in Blender what came of them, and saves each as a
`.blend` with the motion keyed (they play with nothing installed). With Blender 5.3.1 and CLIo Motion 0.34.0:

- **parade**: all 25 characters driven live. Blender's bones are within 0.02 mm of the library's joints; 1.5 ms a
  body a frame in Python.
- **aim**: a target going all the way round a soldier at 51 degrees a second, up and down. Measured on the
  weapon's bone in Blender: within 2.2 degrees half the time, 3.0 for nine tenths, 3.4 at worst. Walking one way
  and facing another he fires 38 rounds; the barrel is within 3.0 degrees of the target as each leaves, and the
  recoil then throws it up to 21 degrees off.
- **ground**: eight bodies cross a mesh of hills that is the library's ground. Planted feet do not slide and do
  not sink; no part's axis goes under the mesh, but for the raptor's toes (31 mm).
- **cloth**: a cape, Blender's cloth, pinned at the shoulders, the body's model as the collision body, through
  standing, walking, running and a turn. Without the collision the cape goes 95 mm into the body; with it, 0 mm.
- **falls** (0.39): eight people pushed over from all sides, one over a log, one on ice. All go down the way they were pushed
  and get up again; bones within 0.01 mm of the joints, no part's axis more than 3 mm under the ground.
- **flight** (0.39): a person takes off on feathered wings, flies round and comes down. Played from its keys, the wing is
  within 0.002 mm of where the library had it.

### People made elsewhere (Meshy, Mixamo, VRoid, Unreal, Rigify)

Import the `.glb`, select its armature, press **CLIo > Move This Person** (the add-on's preferences need the folder of
this repository). Its bones are measured, a character is made with those lengths, and walking, running and turning are keyed
for that body; select a terrain as well and it walks on that. In a script:

    who = live.Person(armature, ground=terrain_object, seed=7)
    for frame in range(1, 241):
        who.step({"speed": 1.4}, 1 / 30)
        who.apply(frame)

A model with no skeleton: have it rigged where it was made (Meshy: Rig), or import `templates/3d/person.rig.json`, put
its armature into the model and bind with **Automatic**.

## Godot (4.3 or later)

`engines/godot` is a GDExtension: one class, `ClioMotionBody`, with the C library compiled in. It works from
GDScript and from C#, in the standard build and the .NET one.

    cd engines/godot
    git clone --depth 1 https://github.com/godotengine/godot-cpp
    scons                                   # or: scons platform=windows use_mingw=yes

    godot --headless --path project --import   # once: lets Godot find the extension in the project
    godot --headless --path project            # the test scenes: prints the measurements, exits with 1 if any is out
    godot --path project                       # the same, then stays open: bodies crossing hills

Godot itself needs no installing: download it from godotengine.org, unzip it, and use the program's full path in
place of `godot`. On Windows `engines\godot\run_tests.ps1 <path to Godot ..._console.exe>` does the steps above
(the extension has to be in `project\bin` first: from the Windows binaries, or built).

In a game: copy `project/clio_motion.gdextension` and `project/bin` into it, import a model of `templates/3d`
(or your own, built on that rig), and

    var body := ClioMotionBody.new()
    body.setup("soldier")
    func _process(delta):
        body.set_speed(1.4); body.set_armed(true); body.aim_at(skeleton.to_local(target.global_position))
        body.step(delta)
        body.pose(skeleton)                 # the bones, found by name

Everything is in Godot's terms: metres, Y up, yaw about Y; the library's world is the skeleton node's own space.
`ground_grid` takes heights sampled from a terrain; `capsules()` gives the solid parts for collision shapes
(the test scene puts a `CapsuleShape3D` on a `BoneAttachment3D` for each); people are knocked down with `knock(push)`, trip
over what `add_thing(at, size, yaw)` lays there, slip where `add_slippery` says, and get up as `minds(heed, steady, up_after)`
tells; `wear(3)`, `take_off()` and `wing(side)` for an `ArrayMesh` are the wings; `happened()` says what met the ground and how
hard; `set_input(index, value)` reaches any
input `c/clio_motion.h` lists.

## Unity (6 or later)

`engines/unity` is a package: **Window > Package Manager > + > Add package from disk**, and choose its
`package.json`. It needs the native library beside it: `clio_motion.dll` (or `libclio_motion.so`,
`libclio_motion.dylib`) in `engines/unity/Runtime/Plugins/x86_64/` - built by `c/build.bat` or `make -C c shared`,
or taken from a release.

- **CLIo Motion > Run the test scenes**: the seven scenes, measured, in the Console. From a shell:
  `Unity -batchmode -projectPath <project> -executeMethod ClioMotion.ClioMotionTests.Run -logFile -`
- **CLIo Motion > Make a scene to play**: every character walking in a ring; press Play.
- The component **CLIo Motion > Body** on an empty object: choose a character, give it a speed and a target.
  With nothing below it, it builds a stand-in from the library (a bone a joint, a capsule with a collider a
  part); with a model built on the rig below it, untick *Build Stand In* and the bones are found by name.
  `AddCapsules(false)` gives such a model the capsule colliders (for Unity's Cloth, hits and pushes);
  `SetGround(terrain)` samples a terrain; *Things* takes box colliders to trip over, *Wings* a pair of wings, and `Knock(push)`,
  `TakeOff()` and `Land()` do what they say; `Body` is the whole interface of `engines/csharp/ClioMotion.cs`.

The library's world is the object's own space, with x to the right, y up and z forward.

## Windows binaries

Releases will carry them (the workflow has still not run). Until then, built here with MinGW from this tree, and
**not run on Windows**: `clio_motion.dll`, the Godot extension, and the C tests as programs
(`c\test_body.exe` and the others, run from the `c` folder: they replay the recorded runs).

## Demo shots (Blender)

`tools/blender/demo.py` builds four short shots with a moving camera, as `.blend` files with the motion keyed,
and renders them if asked (PNG frames, and `.mp4` where `ffmpeg` is found):

    python tools/blender/demo.py --out DIR --render --engine workbench        # or eevee, cycles
        --size 1080x1920 --fps 30 --seconds 6 --shots chase,aim,cape,parade

- **chase**: a horse, a hyena and a raptor run at the camera over hills.
- **aim**: three soldiers walk on while their weapons follow a dragon circling overhead.
- **cape**: a runner in a cape - the library moves the body, Blender's cloth does the cape against it.
- **parade**: nineteen bodies of every kind in a column, a wasp and a dragon over them.

The picture is upright by default (for a phone). The bodies are the stand-in models: capsules. Without a
graphics card the workbench renderer is the quick one (a second or two a frame); on one, open a `.blend` and
render it with Eevee. A shot is a short function: a few bodies, what they are asked to do each frame, and where
the camera is - copy one to make another.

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
5. **The flat interface had no joint names** (a binding had to read the rig file). Since 0.32 it gives the
   names, the parents, the template pose and the solid parts. Its ground is still a level, waves or a grid: a
   binding samples the engine's terrain into a grid. A callback could come.

## Cloth and physics: what the library can offer

The library moves a skeleton by rule; cloth, hair and loose things are the engine's. What joins them:

- **The body as a collision body.** The rig's parts are capsules bound to joints (`rig.json`: `parts`, each
  `joint`, `a`, `b`, `r`). In Blender the model itself collides (done, measured above). For Godot and Unity,
  whose cloth and spring bones want simple shapes: a capsule a part, made from the rig file and parented to the
  bone. Done for both as far as the shapes go (`capsules()`, `AddCapsules`), and measured in their test scenes;
  a cape against them is still to do there.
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

## What is in the hands

Since 0.42 a rifle and a shotgun stand in the hollow of the shoulder, and he looks along them. The stand-in's rigs do it by themselves, and so do models on them. What a
game needs for guns of its own:

- **where it is**: Unity and C# `body.Props(numbers)`, Godot `body.props()`, Python `b.props()`: rear end, direction, up, how far back the pump is, whether the other
  hand has a round. Put your gun's model there, and slide its fore-end back by that much. In a rig the joint `ForeEnd` does it.
- **what it is like**: `Shoulder(Thing.Shotgun, butt, eye, near, each)`, Godot `shoulder(...)`, after `Hold` / `hold` with its other numbers. `js/thing.js` or CLIo Rig
  read them off a model.
- **when it happens**: the event `pump` (`over` 0: back, and with `kind` 1 a spent case flies out; 1: home), and `loaded` after every single shell.
- **where the flash belongs** (since 0.43): `Muzzles(i, all, numbers)`, Unity's component `Muzzles(i)` as points in the scene, Godot `muzzles(i)`, Python `b.muzzles(i)`: the ends of the
  barrels the last shot went through. A gun of your own with several is told by `Barrels(Thing.Rifle, places, together)`, Godot `barrels(...)`: along, up, to the right, in metres.
  The event `fire` has the barrel's number.
- **whose head it is**: `Head(pocket, nape, face)` / `head(...)` for a model with a longer neck or a wide helmet. Without it the stand-in's measures hold.

Blows with a sword (`Swing`, Godot `swing`: 1 a slash, 2 a chop, 3 a thrust, 4 a backhand, 5 from below, 6 out of the scabbard) go at the speed of people since 0.43 and land 0.55 to 0.7 s after
they are asked for: take the moment from the event `strike`, not from a clock. `Blows(pace, goesOn)`, Godot and Python `blows(...)`: quicker or slower ones, and whether he
stays where the step took him. The next one is taken as soon as a cut is done, about 0.15 s after `strike`, and grows out of the first.

### Two hands, and the scabbard

Since 0.45 there are a longsword (`Kit.Longsword`, Godot `set_kit(13)`) and a katana (`Kit.Katana`, 14), held with both hands.

| | Unity, C# | Godot |
|---|---|---|
| how he holds it between blows | `Body.HoldSword(Stance.High)` | `hold_sword(2)`: 0 as it comes, 1 middle, 2 high, 3 beside his head, 4 low |
| a blow from below | `Body.Swing(Blow.Rise)` | `swing(5)` |
| draw it, put it away | `Body.Armed = true`, `false` | `set_armed(true)`, `set_armed(false)` |
| draw a katana with a cut | `Body.Armed = true; Body.Swing(Blow.Draw);` | `set_armed(true)`, `swing(6)` |
| how far it is drawn (0 to 1) | `Body.Drawn` | `drawn()` |
| what it is drawn from | `Scabbard(out mouth, out end, out back, out held)` | `scabbard()`: a dictionary |
| how far away a slash lands | `Body.ReachOf(Kit.Katana)` | `reach_of(14)` |

On a rig the scabbard is the bone `Scabbard`, under the hips; `templates/3d/soldier_longsword.glb` and `soldier_katana.glb` have it, and since this version `soldier_sword.glb` too: a model bound to the old one keeps working without it.
The event `scabbard` (the 44th; in `Happened` its `over` is 0 it begins to slide out, 1 the point is free, 2 the point goes in, 3 it is home) is the one for its sounds. A sword can strike only when it is in the hand, or in both: a second or so after `Armed`.

### Work with a tool

Since 0.46 everybody can use a hammer, an axe, a pickaxe and a shovel (`Kit.Hammer` to `Kit.Shovel`, Godot `set_kit(15)` to `set_kit(18)`).

| | Unity | Godot |
|---|---|---|
| where to stand for it | `StandFor(Kit.Axe, at, into, out stand, out yaw)`, then `Place(transform.InverseTransformPoint(stand), yaw)` | `stand_for(16, at, into)`: `at` and `yaw` for `place` |
| work there, from now on | `WorkAt(at, into)`; `rate`, `deep`, `hold`, `to` if you like | `work_at({"at": at, "into": into})` |
| at something before him | `Body.Work()` | `work()` |
| and stop | `StopWork()` | `stop_work()` |
| what the tool did in this step | `Worked(out what, out at, out way, out speed, out mass)` | `worked()`: a dictionary |
| carry it on the shoulder | `Body.HoldSword(Stance.OnShoulder)` | `hold_sword(5)` |

`into` is which way the tool goes into it: `Vector3.down` for a log or a nail on a bench, level for a wall, from the side for a tree. `Worked` is the place for sounds, chips and damage: speed (m/s) times mass (kg) is how hard it was.
He works only while he stands still. In plain C# the same calls take numbers: `Body.Work(x, y, z, into)`, `WorkFrom`, `Worked`.

### Two who fight

Since 0.44 a blow goes at a point, what the blade meets stops it, and who sees one coming can ward it off. For each of the two, before every step:

| | Unity's component (the scene's own places) | Godot (places in the body's own space) |
|---|---|---|
| strike at a point | `a.Strike(1, point)` | `a.strike(1, point)` |
| his blade can meet the other one | `a.CanMeet(b)` | `a.near_body(b, 1, there)` |
| the other one wards off what comes, for as long as he should | `b.Parry(a)`, then `b.StopParry()` | `b.parry(a, 0, there.affine_inverse())`, then `b.stop_parry()` |
| what the blade met in that step | `a.Met(out what, out who, out at, out push)` | `a.met()`: a dictionary, empty for nothing |
| the other one takes it | `b.Struck(what, push)` | `b.struck(what, push)` |

`there` is where the other one's space lies in this one's: `a_node.global_transform.affine_inverse() * b_node.global_transform`; leave it out when both nodes stand in the same place.
`Coming` / `coming()` gives the seconds until a blow lands, 0.4 to 0.7 when it is first seen: let him need 0.15 to 0.3 s of it before he does something, and sometimes be too late. Posts and walls:
`Body.Near(numbers)`, Godot `near_rods([{a, b, r}])`. When he is struck hard enough, call `Knock`. The test scene `blades` has it all in thirty lines; `js/fence.js` is a whole fight with
a mind for each, to be copied into a script.

## Weight, manners and smoothness

Since 0.40, for people. In **Unity** as fields of the component: `walksLike`, `howMuch`, `weightFelt`, `bodyMass`, `pack`, `armour`,
`muzzleDown`, `smoothing` (weight and smoothing are on from the start). In **Godot** `body.manner(3)`, `body.weight(1.0, 90, 18, 25)`,
`body.ease(1.0)`, `body.low(1.0)`. In **Blender** `live.Person(arm, manner="trained man", style={"weight": 1})`, and in the add-on's
dialog. A gun of your own is twenty-six numbers: CLIo Rig's `thing` writes them into the file it makes
(`asset.extras.clio.thing`), and `Hold` (C#) or `hold` (Godot) takes them; the model itself you hang on the weapon's bone, its
grip at that bone's origin and its muzzle along it.

A game that steps the library at a fixed rate and draws at another shows a jerk that is not in the motion: step once a frame with
the frame's own time (as the component does), or draw between two steps.

## Movement that varies: alive, or a machine

People have both halves of this since 0.33: `life` (0 to 1) makes one step differ from the next, sends eyes and head to
things and shifts the weight of one who stands; a seed gives each body ways of its own. In Unity's component they are on
from the start and every object is somebody else; in Godot `body.life(1, seed)`; in C `cm_body_life`. Still to come:

- **Other bodies.** Animals have none of it yet beyond the idle's small movements.
- **Machine.** The opposite: joints that start and stop at a constant rate and do not overshoot, a head that turns in
  steps, a lag behind what is asked that is always the same.
- **State.** Tired, hurt (a limp: one leg's stance shortened), careful, hurried: each a few numbers of the same kind.

## Next

1. Run the Godot and Unity scenes in the engines and mend what they find.
2. In the library: facing what is aimed at, an exact aim, a scale for recoil, a foot's own slope and roll.
3. Cloth in Godot (a `SoftBody3D` cape against the capsules) and Unity (a `Cloth` against them) as measured
   scenes; a coat or cape as the library's own chains.
4. People on skeletons of their own in Unity and Godot (the code is in JavaScript and Python; it needs C). Until then
   their own retargeting carries the clips: Unity's Humanoid avatar, Godot's humanoid skeleton profile.
5. The machine style; life for animals.
6. Unreal: the C library linked directly, a component, the same scenes.
