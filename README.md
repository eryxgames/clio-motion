# CLIo Motion

Characters that move by rule, not by keyframe. Give a character's proportions and what it should
do (go this fast, face that way, aim there, jump, climb, strike) and CLIo Motion works out the
pose, every step, on any ground: where the feet land, how the hips rise and fall, how the spine,
arms, tail or wings follow. The same rules drive a soldier, a heavy gunner and a jungle commando, a heavy mech, a hyena, a horse, a
raptor, a scorpion, an octopus, a wasp and a dragon, a soldier riding the horse, the spider
mech or the dragon, and people who are not soldiers: a man and a woman in plain clothes, a technician, a
scientist, and one in a hazmat suit - each of whom a wardrobe makes into many.

It runs live inside a game loop, in 2D or 3D, or bakes to sprite sheets and glTF files that Unity,
Godot, Unreal and CLIo load as ordinary animation.

**Try it in a browser:** Gait Bench, in `docs/index.html` (one self-contained page; with GitHub
Pages serving `/docs` it is at https://eryxgames.github.io/clio-motion/). And Model Stage, `docs/stage.html`: a person
made elsewhere (Meshy, Mixamo ...) dropped on the page walks at once.

## What it does

- Walk, run, sneak and gallop chosen from speed and leg length (Froude number), with feet planted
  in the world: no sliding, on slopes, steps and rolling ground.
- Travel in any direction while facing another; turning on the spot; jumping; pouncing.
- Ladders, and a ledge grab: hang by the hands, pull up, stand on top.
- Weapons as data: rifle, one pistol or two, sword and shield, longsword, katana; aiming, reload, block; a shot that goes through the whole body, and a stance against it.
- Blows with a blade that begin at the ground: foot, hips, shoulders, arm, and the edge first, as fast as people are; five of them, one after another.
- They go where they are aimed, what the blade meets stops it, and who sees one coming can ward it off with shield or blade.
- Two hands on the hilt of a longsword or a katana, each with its own guards, footwork and cuts, the whole body behind them; a blade drawn from its scabbard and put back, with a cut on its way out.
- Work with a hammer, an axe, a pickaxe and a shovel, by soldiers and by people in plain clothes: told only what is hit and from which side, a body works out how to stand, bend and hold.
- A gun's muzzles found on its model, one or many, or set by hand, and a flash out of the right one.
- Hands: throwing, lifting and carrying a crate, a fighting stance and three punches.
- Small things taken with one hand from wherever they are and put down again: a squat to the
  floor, a lean to a table, a stretch on the toes to a shelf, a hop to a branch - chosen by where
  the thing is, not by name.
- Ground that ends: a fall off an edge on the arc the speed gives, a landing as hard as the fall
  was long (taken deep, hands out), faces that stop the body and whose edge can be caught, stairs
  taken a step or two at a time. Jumps of the same height at any step length.
- Weapons that change hands: a rifle, one pistol in both hands or one in each, a sword and shield, a longsword, a katana, a chaingun fired from the
  hip (its barrels come up to speed before the first round) and a pair of them, a shotgun pumped
  between shots and loaded shell by shell, a rocket launcher steadied, fired and loaded again, a flamethrower with its
  tanks on the back - any of which any of the three bodies that bear arms puts away and takes up.
- Long guns with the butt in the hollow of the shoulder and the eye behind the sights, also uphill, to the side, and with a gun
  of your own.
- People for a crowd: the soldier's body in plain clothes, an overall and hard hat, a lab coat or
  a hazmat suit, with nothing in the hands, a case in one (a briefcase, a tool box), or a case on
  wheels pulled behind with its axle on the ground wherever the ground is.
- A wardrobe for them: a man's body or a woman's, hair, a hat, a hood, a coat, a skirt, short
  sleeves, bare legs, a backpack, boots - and their colours by name, a build and a height. The
  bench has a panel for it ("Who it is": a woman in red, a tourist, anyone at all) that writes
  what CLIo's `models.json` takes; `spec/wardrobe.json` is the same wardrobe as data, and
  `clio_motion.rig.dressed()` dresses a rig from it in Python.
- Tails, tentacles and stings as chains with follow-through; bites, pinches and grabs that reach
  a target.
- Limbs that keep clear of one another in three dimensions: steps as long as the room between
  neighbouring feet allows, hind feet outside fore feet when the steps overlap, hands outside the
  hips, tails that do not pass through legs. Tested for every body in every gait.
- Water: wading that costs speed, bodies that float off their feet and swim (tread, crawl, dive),
  by their density; a plunge; a body that sinks or floats when it is knocked down.
- Fish (a fish, a shark, an eel) that swim by a wave along the body, one beat for a fixed share
  of their length; a snake that slides through bends that stay on the ground, a worm that goes
  by squeezing, and a blob that rolls, sags, hops and wobbles.
- Swimming (octopus) and flight (wasp, dragon).
- Riding: a rider sprung to the saddle, feet in the stirrups, hands on the reins, who can aim and
  fire from the back of a horse, a spider mech or a dragon in the air.
- Hit reactions and a ragdoll the body can be handed to at any moment. For people also a fall worked out from a push: so
  many newton-seconds, from there, landing here; they sway, step, or go down trying to save themselves.
- A rhythm that is nobody's metronome: strides that drift and differ as they do in people and animals who are measured,
  less in machines, whose bodies give and rock on their joints instead.
- People who are alive: a stride, hips, shoulders and arms as measured on walkers and runners, steps that
  differ from one another, eyes and head that go to things, and a number that makes each one somebody else.
- People on stairs: a whole foot on each tread, the front of it first going down, and the speed gained on the way
  carried on where the stairs end.
- Things that weigh something: the body leans against what it carries, steps shorter, aims later and swings past the target the
  heavier the gun is. Your own gun (a `.glb`) is read and held by its grips.
- People who walk like a man, a woman, a trained man or a trained woman, as much or as little of it as you like.
- Bodies on wheels: every wheel finds the ground under it, hangs on a spring of its own and turns as far as it has come; the body nods, leans, climbs a step one wheel after the other, jumps and gets back
  onto its wheels, a turret on it stays level, an antenna whips. From a recipe, or any `.glb` with a bone for each wheel. In JavaScript so far.
- Riders: a motorcycle that leans and is kept up by steering, and a hovercycle that jumps and flies. Whoever sits on it leans with it, takes the bumps, looks behind him and shoots with one hand while the other steers. In JavaScript so far.
- Creatures of tentacles: nothing but arms round something soft, and only the arms move it. Seven ways: creeping, flinging itself after arms shot far ahead and swinging under beams, on stilts, rolling, flowing, staying and striking, or buried, with arms that come up round their prey. They stretch
  and contract, and catch, carry and throw things and people, whose weight pulls back at them. From a recipe, or any `.glb` with such bones. In JavaScript so far.
- A motion filter that takes the breaks out of a movement and lets nothing come late.
- Models from elsewhere (Meshy, Mixamo, VRoid, Unreal ...) on their own skeletons: the model is measured, and the
  motion is worked out for that body. Hands that come without finger bones are given them. Try one: [Model Stage](https://eryxgames.github.io/clio-motion/stage.html), which
  also records videos of it, for posts and stories that repeat without a jump, or live for as long as you like.
- The sound of the movement: steps, breath, shell, hide, hydraulics, set off by what the body does and by what it treads on,
  live on Model Stage and in its videos. Made, not recorded.
- Groups: line, column, wedge, ring or anyhow in an outline, with the least and the most distance between neighbours,
  kept while they walk.
- Characters from a recipe: a short text that names bones, shapes and poses, which a language model can write, made into a skinned model
  with clips, that walks at once; made of cloth, fur, scales or worn metal, painted with stripes, letters and faces; with a report of
  what is wrong in words, and thirty ready pieces to put in. See [`docs/recipes.md`](docs/recipes.md).
- A look over the clips of any `.glb`: loops that do not close, feet that slide, skin that folds, knees that bend the wrong way, limbs that go into the body.
- Creatures and machines with any number of legs, tails, tongues, jaws and pincers, and creatures that fly on wings with
  joints, on skeletons from
  [CLIo Rig](https://github.com/eryxgames/clio-rig), which makes them for shapes that have none.
- People who are knocked down by a push and get up again, by the way they happen to lie, and pick up what they dropped.
- Wings of skin or feathers for a body that has none: folded, opened, a take-off, flight, and a landing on foot.
- Baking: looping clips to a sprite sheet with an atlas, a 2D cutout (every part a picture, moved
  by the game), a skinned `.glb`, a `.glb` of rigid parts, and CLIo sprite frames.
- Your own art on the same skeletons: a drawing template for Inkscape and a rig for Blender for
  every character. A drawn or modelled character gets every clip with no rigging or animating by
  hand, and a drawn one can be run live in 2D. See [`templates/README.md`](templates/README.md).

## Layout

| Folder | What it holds |
|---|---|
| `js/` | The reference implementation: `core.js` (motion), `rig.js` (looks), `bake.js` (clips and files), `drawing.js` (reads a drawn character), `cutout.js` (plays a 2D cutout), `fight.js` (example game code), `model.js` (moves a model made elsewhere; `fingers.js` gives its hands bones, `creature.js` is for bodies that are not people), `glb.js` (reads and writes `.glb`), `figure.js` (a detailed person), `recipe.js`, `form.js`, `unwrap.js`, `paint.js` and `jpeg.js` (characters from a recipe: text, shapes, the map of the surface, what is painted on it, the pictures in the file), `clipcheck.js` (looks clips over), `group.js` (who stands where in a group), `alive.js` (life for a file's own clips), `wheels.js` (bodies on wheels), `tentacles.js` (creatures that are nothing but arms), `trail.js` (what hangs), `foley.js` (what the movement sounds like; `soundsheet.js` does it for a film), tests. Guide: [`js/README.md`](js/README.md). |
| `tools/` | `gaitbake.js`, the command-line baker (also puts the clips on a model of your own); `recipe.js`, characters from recipes and the look over clips; `look.js`, pictures of a `.glb`; `templates.js`, which writes the templates; `blender/`, the Blender add-on; `godot/`, a cutout player for Godot 4; `clio/carry.py`, which puts the Python package into a checkout of CLIo; `spec.js` and `golden.js`, which write what the other versions are checked against; `foley.js`, the sound of a film from its cue sheet. |
| `templates/` | For artists: a drawing template for Inkscape (`2d/`) and a skeleton with a stand-in model for Blender (`3d/`), per character. Guide: [`templates/README.md`](templates/README.md). |
| `spec/` | The characters and their rigs as data, test vectors for the numeric kernel, and recorded runs of whole characters with their skeletons. |
| `c/` | The C99 library. |
| `python/` | The pure-Python version (standard library only), for CLIo. |
| `bench/` | Gait Bench's and Model Stage's sources; `python bench/build.py` builds `docs/index.html` and `docs/stage.html`. |
| `examples/` | Two pages to open in a browser: a drawn character run live in 2D, and a cutout played. `recipes/`: twenty-two characters as text. (`c/examples/` and `python/examples/`: a character drawn live from C and from Python.) |
| `vendor/ballistic/` | The engine of [Ballistic Foley Lab](https://github.com/eigensoundlab/ballistic), unchanged: steps on floors. |
| `docs/` | The two built pages, for GitHub Pages, and [`recipes.md`](docs/recipes.md), how to write a character as a recipe. |
| `notes/` | Design notes, and what was read and measured. |

## What is ported

The JavaScript version does everything above. Creatures and machines from CLIo Rig, their wings, fingers, the things in the
hands as meshes, reading a gun off its model and the sound are in JavaScript only so far. The C and Python versions are being built up from
the bottom, each stage checked against the reference before the next one starts.

| Stage | JavaScript | C | Python |
|---|---|---|---|
| 1. Numeric kernel: springs, two-bone IK, throw solver, chain fitter, gait rules | yes | yes | yes |
| 2. Ground stepping: speed and turning, any direction, foot planning, jump and pounce, hips, leg IK | yes | yes | yes |
| 3a. Upright bodies whole: the soldier's spine, head, arms and aim, the kits, firing and reloading, the swords, throwing, the crate, stance and punches; the mech's hull and guns | yes | yes | yes |
| 3b. Animals, arthropods and the octopus: bending spines, necks, jaws, claws, arms, tail chains, folded wings; bites, pinches, stings, grabs, ink | yes | yes | yes |
| 4a. Swimming, flight, the ladder, the ledge grab | yes | yes | yes |
| 4b. The ragdoll, riding | yes | yes | yes |
| 4c. People knocked down by a force, up again, tripping and slipping; wings of skin or feathers, and flying on them; thick bodies | yes | yes | through the C library |
| 4d. Weight and momentum of what is carried, ways of walking, a gun of one's own by its numbers, the motion filter | yes | yes | yes |
| 5a. The skeleton, live: every joint of a pose, the move that takes a model's bone from its template to where it is now, the parts the joints carry and their draw order, where a part's picture goes | yes | yes | yes |
| 5b. Clips recorded from the core at run time; a stand-in model in triangles that follows the skeleton | yes | | yes |
| 5c. In an engine: CLIo (models moved by the library, carried in CLIo as `engine/motion`: clips for a game by beats, bodies run live, fliers and swimmers, a model of your own on the skeleton, lines) | | | yes |
| 5d. The C core under another language: a shared library with a flat interface (bodies as plain numbers), loaded by Python as CLIo loads CLIo Picture | | yes | yes |
| 5e. In an engine: Blender live (run and measured); Unity and Godot (written, checked as far as can be without the engines: [`engines/README.md`](engines/README.md)); Unreal (not begun) | | yes | yes |

Stage 1 agrees with the reference to the last bit or two on 1,935 recorded cases, in both languages
(some of them are stage 5a's rule for placing a part's picture).
Stage 2 reproduces 40 recorded runs (1,446 sampled poses of every character) to the ten digits they are
recorded with. Stages 3 and 4 reproduce 208 whole-body runs (11,362 poses of all
twenty-five characters: every number of the pose, the count of each event, what the events carry, and
the mode the body is in); thirteen of them are in water or of the bodies with no legs. Stage 5a
reproduces the skeleton of every third of those poses (2,868:
the joints, the parts they carry, the draw order and shading, the moves). Stage 5b, in Python,
records every clip of every character as the reference's baker does (732 clips, 10,084 poses),
and dresses people from the wardrobe as the reference does (45 looks).

So the C and Python versions now do everything the reference does: every character whole on the
ground, with its weapons and every action; in the water, in the air, on a ladder and on a ledge;
knocked down as a ragdoll from any of these; and a rider on the horse, the spider mech or the
dragon (`cm_step`, `step`). And from a pose they give what a game needs to show it while it
runs: the skeleton for a 3D model built on `templates/3d`, or the parts back to front for 2D
(`cm_skeleton_step`, `clio_motion.rig.skeleton`). The first engine is CLIo: a model in a game's
`models.json` with `"motion": "hyena"` walks, attacks, staggers, falls as a rag doll and lies,
with no clip kept in the game's files (CLIo carries the Python package; `tools/clio/carry.py`
puts a newer one in). For 3D engines see [`engines/README.md`](engines/README.md): Blender is driven live and measured; the Unity package and the Godot extension are written but have not been run in those engines; Unreal is left.

## Use

JavaScript, live:

    const M = require('./js/core.js');
    const ch = M.CHARACTERS.soldier, env = { terrain: (x, z) => 0 };
    const S = M.createState(ch, env);
    const style = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 };
    const pose = M.step(S, ch, { speed: 1.4, steer: 0.5, armed: true }, style, env, 1 / 60);

    // something small, with one hand: for one step, then the body does the rest
    M.step(S, ch, { take: { at: [0.5, 0.76, -0.1], item: 'teacup' } }, style, env, 1 / 60);
    // ... S.events has { type: 'take', pos, hand, kind } when the hand got there; pose.item is the thing while it is held
    M.step(S, ch, { place: { at: [0.45, 1.3, 0.2] } }, style, env, 1 / 60);

    // ground that ends: the events say what happened, the game says what it means
    for (const e of S.events) {
      if (e.type === 'bump' && e.over < 2.3) M.grabLedge(S, ch, env, [e.x, e.y, e.z]);   // a face ahead: catch its edge
      if (e.type === 'impact' && e.hard > 1.2) M.step(S, ch, { die: {} }, style, env, 1 / 60);   // too far a fall
    }

Bake files for an engine:

    node tools/gaitbake.js all --out out
    node tools/gaitbake.js soldier --kit sword --out out

C:

    make -C c            # builds libclio_motion.a and runs its tests

    const cm_character *ch = cm_character_find("soldier");
    cm_state S; cm_input in = { 0 }; cm_pose pose;
    cm_state_init(&S, ch, ground_height, NULL);
    in.speed = 1.4; in.steer = 0.5; in.armed = 1;
    cm_step(&S, ch, &in, &CM_STYLE, ground_height, NULL, 1.0 / 60, &pose);

    /* a rider: step the mount first, then the rider */
    cm_mount_up(&S, ch, &horse_state, cm_character_find("horse"));
    cm_step(&horse_state, horse, &horse_in, &CM_STYLE, ground_height, NULL, 1.0 / 60, &horse_pose);
    cm_step(&S, ch, &in, &CM_STYLE, ground_height, NULL, 1.0 / 60, &pose);
    in.die = 1;          /* knocked down: the ragdoll takes the body from wherever it is */

Python:

    import clio_motion as cm
    ch = cm.characters()["soldier"]
    S = cm.create_state(ch, ground_height)
    pose = cm.step(S, ch, {"speed": 1.4, "steer": 0.5, "armed": True}, cm.STYLE, ground_height, 1 / 60)

A model of a person made elsewhere, on its own skeleton (Meshy, Mixamo ...):

    node tools/gaitbake.js person --fit my.glb --seed 7 --out out      # writes out/my_clio.glb
    node tools/fingers.js my.glb                                      # only gives its hands finger bones: my_fingers.glb

A model of your own (built on `templates/3d`, see [`templates/README.md`](templates/README.md)):

    node tools/gaitbake.js soldier --model my_soldier.glb --out out    # writes out/my_soldier_clips.glb

## Tests

    node js/test/run.js                 # the reference: every test, then the recorded runs
    make -C c test                      # C: the kernel's numbers, the ground replays, the whole-body replays and skeletons
    python python/tests/test_kernel.py  # Python: the kernel's numbers
    python python/tests/test_ground.py  # Python: the ground replays
    python python/tests/test_body.py    # Python: the whole-body replays and skeletons
    python python/tests/test_clips.py   # Python: every clip, as the reference's baker records it (half a minute)
    python python/tests/test_mesh.py    # Python: the stand-in model in triangles
    python python/tests/test_model.py   # Python: models from elsewhere, against the JavaScript
    make -C c shared                    # the shared library: c/build/libclio_motion.so (.dylib; build.bat on Windows)
    CLIO_MOTION_LIB=c/build/libclio_motion.so python python/tests/test_native.py   # every recorded run through it, from Python
    python tools/blender/test_addon.py  # the Blender add-on, the whole way round (needs pip install bpy; not in CI)
    python tools/blender/test_scenes.py # Blender, live: four test scenes, measured (needs pip install bpy; not in CI)
    python tools/blender/test_people.py out/figure.glb   # Blender: people on skeletons of their own
    python tools/blender/demo.py --out DIR --render   # demo shots with a moving camera: .blend files, frames and .mp4
    LD_LIBRARY_PATH=c/build dotnet run --project engines/csharp/test -- spec   # every recorded run through the C# binding
    LD_LIBRARY_PATH=c/build dotnet run --project engines/unity/Standin~        # the Unity package's arithmetic, with no Unity

After a change to `js/core.js` that is meant to change the motion, `npm run spec` records the
reference again; the C and Python versions then have to follow.

## How the versions are kept the same

`tools/spec.js` writes the built-in characters as JSON and, for each function of the numeric
kernel, a few dozen inputs with the outputs the reference gives, and the characters again as a C
table. `tools/golden.js` plays 88 runs described as data in `spec/scenarios.json` (every character
through its gaits on rolling ground; turns, sidesteps, drifting, blows, steps, jumps and pounces;
the soldier aiming, fighting, carrying and climbing; hunts, stings, a swim and two flights; every
character knocked down, from the ground, the air, the water, a ladder and a ledge; a rider on the
horse, the spider mech and the dragon, thrown, and refused by a hyena; three with the style
setting `still`; three many-legged bodies turning on the spot) and records the whole pose
ten times a second. They are written to `spec/body/` as replays that need no JSON reader: every
input step by step, the calls that change mode (take off, dive in, take hold of a ladder, mount),
the whole pose, and the events; a run with a rider carries the mount's inputs too. The 28 of them
that use only what the ground step reads are also written to `spec/ground/`, with what the ground
step alone must leave behind. For every third pose `spec/skeleton/` holds a digest of its live
skeleton: every joint's place and axes, the parts carried, the draw order and shading from the
side, and the joints' moves from the template. The rigs themselves (joints, template pose, parts)
are written as data to `spec/rigs.json`, and again for C and Python. A port passes a stage when
it reproduces those numbers.

The ragdoll decides many times a step whether a point touches the ground. So that every language
and every maths library decides alike, a point within a tenth of a micron of the ground counts as
touching. A standing body that has to bring a foot back under it picks the worst placed; feet
that mirror each other are equally badly placed to the last digit or two, so of those the first is
taken (a later one has to be worse by more than a billionth of a leg).

`spec/clips.txt` holds every clip of every character and kit as the baker records it, one number
a pose; the Python recorder has to give the same.

## Planned

- Unity and Godot run and mended in the engines; Unreal, on top of the live skeleton.
- A flier from CLIo Rig that lands, folds its wings and walks on them, as bats do.
- The fall from a push, getting up again and jointed wings in C and Python.
- A winged person saved as a .glb with the wings on the skeleton.
- Models from elsewhere: four-legged ones, skirts that swing, and the same in C for Unity and Godot.
- Recipes: fingers, and the same from Python.
- A release of the shared library for every machine (the workflow is written; it has not run
  yet), and `--get-motion` in CLIo to fetch it.
- Groups: flocks, swarms and herds, squads that carry on when members are lost, and the same in C and Python
  (formations with distances are there, in JavaScript). Vehicles: hover craft and drones,
  then cars and buggies, then tanks, as a new kind of body with crew seats. See
  [notes/groups-and-vehicles.md](notes/groups-and-vehicles.md).
- A first-person arms view, with the FPS demo.
- For artists, next: shape keys and wrinkle maps driven by how far each joint is bent, helper
  bones, and the artist's own bones swung as chains
  ([notes/skinning-organic-models.md](notes/skinning-organic-models.md)); a cutout player for
  Unity; animal heads whose picture turns with the head; separate pictures for fore and hind
  legs; a skeleton variant laid out for humanoid retargeting.
- Flight that a game can use as behaviour, not only as a pose: take-off run and landing flare,
  banking turns with a turn radius that follows from speed, soaring and stooping (birds of prey),
  perching; a bat (erratic, flapping, roosting upside down); hovering insects with darting moves;
  a floating creature that drifts and bobs with no wings at all (a beholder, a jellyfish of the
  air), steered by small corrections.
- Next for people: sitting and standing up, pushing and pulling, a roll out of a hard landing, a
  crawl, falling free, dancing to a tempo; four-legged animals that paddle; keeping apart in a crowd (a sidestep, a
  turned shoulder, a shortened stride); axes, spears and tools, each with its own way. See
  [notes/motion-study.md](notes/motion-study.md) for what has been measured so far and how many
  bodies a core steps.
- Many bodies from one stride, in the library and not only in the bench: see
  [notes/motion-study.md](notes/motion-study.md).
- More kinds of body worth simulating: a walking plant (roots as legs, a stalk that sways and a
  head that snaps), a centipede (a wave of many legs), a crab (sideways gait, claws), a frog (crouch and leap, tongue as a
  chain), a kangaroo (hopping with a tail as a third leg), a horse with a rider, a bird on the
  ground (hop and walk, head stabilised), a giant with slow heavy steps, swarms and flocks of small
  simple bodies.

## Engines

See [`engines/README.md`](engines/README.md) for the ways into a 3D engine, the Blender test scenes and the C#
binding, and what has been run where.

- Unity: import the `.glb` with glTFast; slice the sheet by frame size or read the atlas.
- Godot: the `.glb` imports directly; use the sheet with `AnimatedSprite2D`.
- Unreal: import the `.glb` through Interchange as a skeletal mesh with animations.
- CLIo: `python clio.py GAME --import-model <id>.glb`, or paste the entry from `<id>_clio.json`
  into the game's `sprites.json`.

Every `.glb` the baker writes for the built-in characters passes the Khronos glTF validator with
no errors or warnings, and CLIo's own importer reads every clip. They have not yet been opened in
Unity, Godot or Unreal.

## Citing

If you use CLIo Motion in research or in something you publish, please cite it. This DOI is for
all versions and always resolves to the latest:

> Sandner, D. *CLIo Motion*. Zenodo. https://doi.org/10.5281/zenodo.25193046

Daniel Sandner, ORCID [0000-0002-1041-814X](https://orcid.org/0000-0002-1041-814X). The same is in
[`CITATION.cff`](CITATION.cff), which GitHub turns into a "Cite this repository" button.

## Licence

Apache License 2.0, for every version in this repository. Copyright 2026 Daniel Sandner.
See `LICENSE` and `NOTICE`.
