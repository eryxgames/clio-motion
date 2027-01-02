# CLIo Motion: the JavaScript reference, and the baker

This is the guide to `js/` (the motion core, the rigs and the baker) and to `tools/gaitbake.js`,
which writes sprite sheets, glTF files and CLIo sprite frames. The JavaScript version is the
reference: the C and Python versions are checked against what it computes (see `spec/`).
No dependencies beyond Node.js.

| File | What it is |
|---|---|
| `js/core.js` | The motion core: gait rules, foot planting, inverse kinematics, springs, turning, travel in any direction, sideways aim, props and kits, reload, sword and shield, grenade throw, crate carrying, fighting stance and punches, animal bodies (gallop, bending spine, tail chains, bite, pounce), arthropods, the octopus, swimming, flight, jump, idle, ladder, ledge grab, hit reactions, ragdoll. No rendering. |
| `js/rig.js` | Character looks: the parts of each rig, their colours, draw order, joints and image slots. |
| `js/bake.js` | Records clips and writes sprite sheets, glTF and CLIo sprite frames. Runs in Node and in a browser. |
| `js/tools.js` | Work with a hammer, an axe, a pickaxe and a shovel. Adds itself to the core; without it there are no such kits. |
| `js/fight.js` | Example game code: two characters in a fistfight, driven only through the core's inputs and events. |
| `js/fence.js` | The same with sword and shield: two who keep their distance, step in, strike, see a blow coming, ward it off or go back, and answer. |
| `js/model.js` | Moves a model made elsewhere on its own skeleton: measures the body, live poses, and clips written into the file. |
| `js/fingers.js` | Finger bones for hands that come without them. `model.js` calls it (`fingers: false` leaves the hands as they are). |
| `js/creature.js` | The same as `model.js` for skeletons that [CLIo Rig](https://github.com/eryxgames/clio-rig) made: creatures and machines with any number of legs. `model.js` hands such files over by itself. |
| `js/mouth.js` | A creature's mouth, told to bite, roar, show itself slowly or stay open: [The mouth](#the-mouth-of-a-creature). `creature.js` uses it. |
| `js/wings.js` | Wings with joints: a beat, and a flight that follows from weight and span, with one pair or two (`WingR2_1` ...: the hind pair leads, as a dragonfly's does). `creature.js` uses it for models with wings. |
| `js/fall.js` | A person knocked down by a force. Adds itself to the core. |
| `js/rise.js` | And getting up again, however he lies. Needs `fall.js` before it. |
| `js/stumble.js` | Tripping over what lies about and slipping on what is wet. Needs `fall.js` before it. |
| `js/winged.js` | Wings of skin or feathers for a body that has none: their corners in every step, take-off, flight and landing. |
| `js/bat.js` | A bat as a .glb, made from formulas. |
| `js/props.js` | The things people hold, as meshes to the core's measures. |
| `js/recipe.js` | A character from a recipe: `ClioRecipe(ClioGlb, ClioForm, { paint: ClioPaint, unwrap: ClioUnwrap, jpeg: ClioJpeg }).make(text)` gives a `.glb` and what was wrong. Without the last three, colours are in the corners and there are no pictures. The format: [`docs/recipes.md`](../docs/recipes.md). |
| `js/unwrap.js` | The surface cut into pieces and laid out on a square: `ClioUnwrap(pos, idx, width, {gap, fine})`. Pieces are packed by their outlines; one that is too long for the square is cut across. |
| `js/paint.js` | Material and paint, worked out for every point of that square from the place it has on the body: `ClioPaint(ClioForm)(bones, meshes, {shade, tint, tall})` gives colour, normal, shade with roughness and metal, and glow. `ClioPaint.MATERIALS`, `ClioPaint.LAYERS`: what there is. |
| `js/jpeg.js` | A picture as the bytes of a `.jpg`, with no library: `ClioJpeg(bytes, width, height, quality, channels)`. |
| `js/form.js` | Its skins: simple shapes on bones, joined into one surface, made light and shared out among the bones. |
| `js/clipcheck.js` | Looks through the clips of any `.glb`: `ClioClipCheck(ClioGlb)(bytes)` gives numbers for each clip and `problems` in words. |
| `js/alive.js` | Life for a file's own clips: `A = ClioAlive(ClioGlb)(glb)`, then for each of many `L = A.start(seed, life)`, `A.step(L, clip, life, dt)`, `A.pose(L)`. Each plays the clip in his own time and with movements of his own on top of it. Needs `glb.js`. |
| `js/group.js` | Who stands where in a group, and how they keep it while they walk: `ClioGroup.places({ n: 7, min: 0.8, max: 1.6, shape: 'wedge' })` gives places from the leader, `ClioGroup.steer(who, places, o)` a speed and a heading for each, which `M.step` takes. Needs none of the other files. |
| `js/wheels.js` | Bodies on wheels, driven live on any ground, motorcycles and what hovers: [On wheels](#on-wheels). Needs `glb.js` to read models, and nothing else. |
| `js/rider.js` | Somebody on a motorcycle or a hovercycle: leans, braces, looks about, shoots with one hand: [Riding](#riding). Needs `core.js`. |
| `js/tentacles.js` | Creatures that are nothing but arms: they pull, push, swing, leap, roll and flow by their arms alone, catch things and people, or stay buried and come up round them: [Tentacles](#tentacles). Needs `glb.js` to read models, and nothing else. |
| `js/trail.js` | Hair, scarves, sashes: chains of bones that hang from a model. `model.js` finds and moves them by itself; without this file they stay stiff. |
| `js/foley.js` | What a movement sounds like: marks in (a foot lands, lifts, a blow), sounds out, live or mixed into a loop. Needs `vendor/ballistic/engine.js`. |
| `js/soundsheet.js` | A film's cue sheet made into its sound, its log and its .wav. |
| `js/test/` | Tests without a screen; `node js/test/run.js` runs them all. |
| `tools/gaitbake.js` | Command-line baker. |
| `tools/recipe.js` | Characters from recipes, with pictures and a report; `--texture`, `--maps` and `--skin` for what is painted on them; `--check any.glb` for the clips of any model. |
| `tools/look.js` | Pictures of a `.glb` and its clips on one sheet. |

## Use

    node tools/gaitbake.js all --out out
    node tools/gaitbake.js soldier --out out --clips idle,walk,run,die --frames 12
    node tools/gaitbake.js spider --clio-size 32 --clio-view side
    node tools/gaitbake.js soldier --kit pistols --out out

Options: `--frames N` frames per looping clip (default 8), `--frame WxH` sprite frame size
(default 64x64), `--clio-size N` height in pixels of the CLIo sprite (default 28),
`--clio-view front|side` (default front, which is how CLIo's first-person levels show monsters),
`--kit rifle|pistol|pistols|sword|longsword|katana` (soldier only; files for a kit other than the rifle are named `soldier_<kit>`),
`--kit hammer|axe|pickaxe|shovel` (soldier and person).
The clip list must include `idle`: it is the rest pose.

## Output, per character

- `<id>.glb`: glTF 2.0 with a skinned skeleton. One mesh, a joint hierarchy (`Hips`, `Spine`,
  `Head`, `UpperLeg_R`, `LowerLeg_R`, `Foot_R`, `Toe_R`, `UpperArm_R`, `LowerArm_R`, `Hand_R`, ...),
  every vertex bound to exactly one joint. Clips animate joint rotations, plus translation on the
  root and on the few joints that slide (weapon recoil, backpack). A joint that slides in any clip
  has its place written in every clip, so a program that leaves unwritten channels as the last
  clip had them (Blender does) shows each clip right.
- `<id>_parts.glb`: the same clips with every part as its own rigid node and no skin.
- `<id>_sheet.png` and `<id>_sheet.json`: sprite sheet and atlas in the JSON-hash form
  (`frames`, `animations`, `meta.frameTags`). `meta.clips` gives each clip's length in seconds
  and ground speed in metres per second; `meta.pivot` is the point on the ground under the body.
- `<id>_cutout.png` and `<id>_cutout.json`: the character as a 2D cutout. Every part is a picture
  of its own in the `.png`; the `.json` says where each picture is in every frame of every clip.
  See "2D: live, and as a cutout" below.
- `<id>_clio.json`: an entry for CLIo's `sprites.json` (`palette`, `pixels`, `walk`, `attack`, `muzzle`).

Clips: `idle`, `walk`, `back`, `left`, `right` (walking backwards and stepping sideways while
facing forwards), `run` (trot for the quadruped), `sneak`, `jump`, `attack`, `hit`, `turn`,
`die`; and for the soldier `reload`, `throw`, `pickup`, `carry`, `putdown`, `guard`, `jab`, `cross`,
`hook` and `climb`. Looping clips cover exactly one cycle. All clips are in place.

- `reload` starts with empty magazines and reloads every weapon of the kit in turn.
- `hit` is a stagger from a blow from the front: the body slides back, steps and recovers.
- `turn` is a half turn on the spot; it ends facing the other way.
- `die` is a recorded ragdoll fall after a blow from the front; it plays once and ends lying still.
- `throw` is an overarm grenade throw. The grenade leaves the hand about two thirds of the way through.
- `pickup`, `carry` and `putdown` go together: a crate 0.44 x 0.36 x 0.50 m is lifted from the ground
  in a squat, walked with, and set down. The sprite sheet shows the crate. The glTF files do not:
  attach your own box to the joint named `Carry` (the grenade has a joint too, `Grenade`).
- The hyena has `gallop` as well, its `attack` is a bite, and `pounce` is a leap that lands jaws
  first. The pounce is in place like every clip; `meta.clips.pounce.metres` in the atlas gives the
  distance it covers.
- The raptor has `attack` (bite) and `pounce` like the hyena, and no gallop. The scorpion's `attack`
  is a pinch with one claw, and it has `sting`, the tail strike; it has no `jump`.
- The octopus has `walk` (a crawl on the bottom), `attack` (an arm shot out to grab), `swim` (one jet
  cycle, in place, with its speed in the atlas) and `hover` (hanging in the water, arms spread).
- The mantis's `attack` is a strike with both forelegs. The wasp's `attack` is its sting. Fliers
  have `fly` (one wingbeat at cruising speed, in place, with its speed in the atlas), and the wasp
  `hover` as well.
- With sword and shield (`node tools/gaitbake.js soldier --kit sword`, sample `soldier_sword`), `attack`
  is a slash, `chop`, `backhand` and `thrust` are the other blows, `block` brings the shield up, and
  there is no `reload`. A longsword and a katana have `rise`, a blow from below, instead of `block`. All three have `draw` and
  `sheathe`, and the katana `drawcut`.
- With a tool (`--kit axe`) there is `work`, a loop from one blow, or one shovelful, to the next.
- `guard` is the fighting stance (a loop). `jab`, `cross` and `hook` start and end in it and are
  recorded at 24 frames a second, since they are over in half a second.

## Your own art

`templates/` has a drawing template for Inkscape and a skeleton for Blender for every character;
[`templates/README.md`](../templates/README.md) is the guide. In code:

- `B.templatePose(ch, { kit })`: the pose a model is built in. Standing with `still: 1`, weapons
  put away, a biped's arms straight, out and down (`arms: 0` leaves them hanging, as the drawing
  template has them).
- `B.rig(ch, { kit })`: the rig as data (what `templates/3d/<name>.rig.json` holds).
- `B.glbTemplate(ch, { kit })`: the stand-in model in the template pose, skinned, no clips.
- `B.glbCheck(ch, bytes, { kit })`: compares someone else's `.glb` with the rig. Returns
  `{ ok, errors, warnings, joints, offset }`.
- `B.glbFit(ch, clips, bytes, { kit })`: puts the clips on that model. Returns `{ glb, report }`.
  Each joint is given the movement its rig joint makes in the world, measured from the template
  pose, so the model's bones may point any way; nodes that are not rig joints follow the nearest
  rig joint above them. `node tools/gaitbake.js <character> --model my.glb` does this from the
  command line and writes `my_clips.glb`; `--check` only reports.
- `B.glbFollows(ch, clips, bytes, bindPose)`: how closely a skinned file follows the rig (the
  stand-in model's parts, carried by the file's joints, against where the rig puts them).
- `B.svgTemplate(ch)`: the drawing template. `R.partPlace` and `R.partFrame` say where a part's
  picture goes on its bone, and take a drawing apart. In the rig file, a joint marked `carried`
  is for something the body carries (weapon, magazine, pack, load): the body's own skin is not
  weighted to it.

## 2D: live, and as a cutout

Live, in a JavaScript game: the core gives a pose every frame, `rig.js` says what to draw for it.

    const prims = R.buildPrims(pose, ch);                       // the character's parts, in the world
    const proj = R.projector({ cx: camX, cy: camY, cz: S.pz, yaw: 0, pit: 0, ppm: 120, ox: 400, oy: 300 });
    const items = R.sprites(prims, proj, 120, art);             // what to draw, back to front
    R.drawSprites(ctx, items);                                  // on a 2D canvas; or draw the items yourself

`art` is optional: the pictures of the parts, by name. `GaitDrawing.read(svgText, ch, R)`
(`js/drawing.js`, browser only) makes them from a character drawn on its template and resolves
to `{ parts, done, empty, missing, failed, linked }`; pass `parts`. Without it the plain shapes
are drawn. Each item is a picture with the place `R.partPlace` gives it, or a plain capsule or
disc with its colour. The body turns round by itself when its heading does; far-side parts come
darker (`im.dark`). `examples/live2d.html` is a complete page.

As a cutout, for any engine: `B.cutout(ch, clips, { parts })` returns `{ json, rgba, w, h }`, the
description and the atlas (the baker and Gait Bench write them as `<id>_cutout.json` and
`<id>_cutout.png`). In the file:

- `sprites[i]`: `rect` `[x, y, w, h]`, the picture's place in the `.png`; `pivot` `[u, v]`, a
  point of that picture in pixels from its top left (for a drawn part, its joint); `part`, the
  drawn part it shows or null for a plain shape; `joint`, the skeleton joint it hangs on.
- `clips[name]`: `loop`, `seconds`, `metresPerSecond`, `times`, and `frames[f][i]` =
  `[x, y, angle, scaleX, scaleY, order, tint]` for sprite `i`: put the pivot at (x, y), in metres,
  x to the right and y down with the ground at 0; turn the picture by `angle` (radians, clockwise
  on the screen); scale it by `scaleX`, `scaleY` (metres to a picture pixel; negative means
  mirrored); draw in rising `order`; multiply its colour by `tint`.
- Between two frames move, turn (the short way round) and scale in a straight line; take order
  and tint from the earlier one; if a scale changes sign (the body has turned round), hold the
  earlier frame. A looping clip runs from its last frame into its first.

- `pictures[part]`, for a drawn character: `rect` and how the picture lies on its bone (`axis`,
  `box`, `len`, `r`), which is what `partPlace` wants; `sprites[i].rigPart` is the number of the
  rig part the sprite shows. A game that runs the core live (in C or Python, below) draws from
  these and never reads the clips.

`js/cutout.js` is a complete player (`GaitCutout.sample`, `GaitCutout.draw`) and needs no other
file. `tools/godot/clio_cutout.gd` is the same for Godot 4; it was written from Godot's
documentation and has not been run. `tools/godot/check_cutout.gd` checks it against
`js/cutout.js` on your machine (how: at the top of that file). For Unity: y is up there, so use (x, -y), turn by -angle,
and measure the pivot from the picture's bottom left.

The cutout shows the body from its right side, in place, like the sprite sheet; mirror the whole
character to face left. A plain shape's picture is stretched along its length as the part
foreshortens, so its round ends flatten a little. Muzzle flashes and the carried crate are not in
it.

## The skeleton, live

`buildPrims` is the reference's own drawing: it places every part from the pose directly, and it
squashes and stretches. For a model with bones, and for the C and Python versions, there is a
second, stricter way that goes through joints:

    const sk = B.liveSkeleton(ch, pose, prevSk);    // sk.frames[j]: { o, x, y, z }, the rig's joints for this pose
    const m = B.jointMove(sk, j);                   // 4 x 4, glTF axes: world = m * rest, for a model on templates/3d
    const parts = B.liveParts(sk);                  // the parts those joints carry; R.order and R.sprites take them

`B.rigData(ch)` is the rig as data: joints (name, parent, the template pose) and parts in their
joints' frames. `tools/spec.js` writes it for every character and kit to `spec/rigs.json`, and
the C and Python versions (`cm_skeleton_step`, `clio_motion.rig.skeleton`) are checked against
this one on 2,636 recorded poses. `node js/test/skeleton_test.js` (part of the usual run) checks
this one against `buildPrims`: the same draw order and shading from three sides in every frame of
every clip, parts within a few hundredths of a percent of leg length on average, and every
joint's move bringing the template joint to where it is now. Where the two differ, a body is
squashing (the octopus's mantle while it swims, by up to 19% of leg length; a body rolling as a
ragdoll, a few percent) or a one-picture foot is bending at the toes (up to 8 degrees).
`js/test/cutout_test.js` also places a drawn character live from nothing but the cutout file's
`pictures` and the skeleton, and finds each part where the clip has it.

## Engines

- Unity: import the `.glb` with glTFast; slice the sheet by frame size or read the atlas.
- Godot: the `.glb` imports directly; use the sheet with `AnimatedSprite2D`.
- Unreal: import the `.glb` through Interchange as a skeletal mesh with animations.
- CLIo: `python clio.py GAME --import-model <id>.glb`, or paste the entry from `<id>_clio.json`
  into the game's `sprites.json`.

## Checked

- All twenty-eight `.glb` files that `tools/gaitbake.js` writes for the built-in characters (twelve characters and the soldier's two other kits, skinned and in parts) pass the Khronos glTF validator with no errors or warnings. So do the fourteen template files, and the files made by putting the clips on models that Blender exported.
- CLIo's own `engine/gltf.py` reads every clip of all twelve characters from them.
- The skinned files were played back through their joint hierarchy and compared with the rig:
  joints are where the rig puts them (to 2 mm in the ragdoll clips), and parts land within 0.1% of
  leg length on average, also when aiming well off to the side. The worst cases are parts that
  change length, which one joint cannot follow: the octopus's mantle as it jets (about 18% of leg
  length), the quadruped's body in the death clip (about 7%) and the soldier's shoulder line
  while carrying (about 3%).
- Throws: the grenade comes down within 2 cm of the target at 2 to 14 m. Crate: hands stay on the
  handles to within 1 cm from grab to release, on the ground and on a table. Punches: the fist
  reaches a target inside arm's length to within 2 mm (jab, cross); the hook is a short-range punch.
- Hyena: walk, trot and gallop from 1 to 11 m/s at 30 and 120 steps a second with no foot sliding;
  tail links keep their length exactly. A bite reaches a target within the neck's reach to the
  millimetre. A pounce from a stand brings the jaws down within 16 cm of targets 2 to 4.5 m away
  (about 30 cm short from a running start).
- Tails: on all three tailed creatures, at 30 and 120 steps a second, the links keep their length
  exactly and the chain settles after a run, a hard turn and a stop. A stop throws the tip 7 to
  19 cm forward; the stride's sway reaches the tip a third to most of a stride after the root.
- Raptor: walks and runs from 1.4 to 12 m/s with no foot sliding; bites and pounces land within
  8 cm. Scorpion: never fewer than four feet down; a pinch inside its reach lands exactly, a sting
  on a target the tail can reach over the back within 2 cm. Knocked down, tails and the scorpion's
  claws go limp, fall with the body and lie on the ground.
- Octopus: crawls from 0.4 to 1.4 m/s with no planted tip sliding and at least four arms down;
  a grab inside its reach lands within 4 cm. Swimming, its average speed is within 0.06 m/s of the
  speed asked for from 0.8 to 3 m/s, it holds its depth to 7 cm, and arm links keep their length.
- Step rate: tails and arms are worked in steps of 1/120 s whatever the game's step, so a game at
  30 steps a second gets the same motion (checked on every tail and on the swimming arms).
- Mantis: at least two feet down at a walk, no foot sliding; a strike inside its reach puts the
  hooks 6 cm either side of the target. Fliers: the speed and height asked for are held (height to
  about 12 cm over rolling ground); wing, leg and tail bones keep their length; results at 30 and
  120 steps a second match. The dragon holds 5 m/s when asked to stop, and glides 95% of a dive.
  Shot down at 4 m it falls and lies on the ground.
- Sword and shield: each blow lands 0.55 to 0.7 s after it is asked for; the point goes at 13 to 15 m/s (a
  thrust at 5) and reaches 1.7 to 1.9 m in front; the edge is never more than 4 degrees off its way; hands stay on
  the grips; a slash sweeps 1.7 m across and a chop 0.2 m; a thrust stays within 2 cm of a straight line. The hips are at their fastest
  before the shoulders, these before the point; the front foot comes down within 0.09 s of the blow. Arm and blade pass
  the shield without touching. Striking at a walk works.
- Two hands: the blows of a longsword land after 0.57 to 0.72 s, its point goes at 13 to 14.5 m/s and the blade turns at up to 650 degrees a second; a katana's land after 0.43 to 0.59 s, at 15 to 17 m/s
  and 940 degrees a second at most. The edge is within half a degree of its way; out of the scabbard it turns into it first, and is there when the cut lands. No hand is ever more than 6 mm off the hilt, in all guards, standing to running, at 30 and 120 steps a second, on a thick body
  as well. While a point is in the scabbard, blade and scabbard are in one line. In eight minutes of fights, two with sword and shield ward off 74 in 100 blows,
  with longswords 51, with katanas 46.
- Tools: the hammer lands within 2 mm of a nail at 1 to 1.9 m, the axe within 2 cm on a log, both within 9 cm where he has to reach far (a tree from the side, a nail half a metre over the ground); on slopes and in thick armour the same. The hammer goes at 6 m/s, the axe at 12 to 13,
  the pickaxe at 11. Hands stay within 1.2 cm of the handle, the handle goes past the belly, and called away in the middle of a blow he lets the tool down first. What a shovel throws comes down where it should.
- Any direction: on five characters, at six directions, the body goes exactly the way asked, no
  planted foot slides, and the hips stay within 7% of standing height. Going from 3 m/s forwards
  to backwards takes 0.56 s to stop. On hills that vary both ways, feet of the soldier, the
  hyena and the raptor follow the ground to within a millimetre while wandering, turning and
  sidestepping.
- Ledge: on walls of 2.0 to 2.6 m, on flat and rolling ground, at any heading and at 30, 60 and
  240 steps a second, the hands stay on the lip to the millimetre while hanging, no knee goes
  into the wall, the pull-up takes 1.5 s with the hips never faster than 2 m/s, and the body
  stands on top and walks on.
- Horse: walk, trot and gallop from 1 to 15 m/s at 30 and 120 steps a second with no foot sliding;
  the same bite and jump as the other animals.
- Riding: on the horse, the spider mech and the dragon, at 30, 60 and 120 steps a second, on
  rolling ground, through a gallop, turns and a stop, and on the dragon in a banked turn in the
  air: the feet stay exactly in the stirrups, the hips rise at most 7 cm from the seat, the hands
  stay on the reins (within 2 cm in a banked turn), and the rifle fires from the saddle. A rider
  thrown at 9 m/s falls and lies on the ground.
- Fights: one-minute and 90-second fights at 30, 60 and 120 steps a second, on flat, rough and
  stepped ground. No planted foot slides or sinks into the ground, the two never stand inside each
  other, and each fight has knockdowns and recoveries.
- Not yet opened in Unity, Godot or Unreal.

## Using the core live

`core.js` can also run inside a game loop. Each step takes an input and returns a pose in world
coordinates:

    const M = require('./js/core.js');
    const ch = M.CHARACTERS.soldier, env = { terrain: x => 0 };
    const S = M.createState(ch, env);
    const style = { bounce: 1, stride: 1, arm: 1, lean: 1, step: 1, snap: 0.3 };
    const pose = M.step(S, ch, { speed: 1.4, crouch: 0, armed: true, steer: 0.5 }, style, env, 1 / 120);

The style: `bounce`, `stride`, `arm`, `lean` and `step` scale those parts of the motion (1 is
plain), `snap` is how sharply a foot is put down. `still` (0 to 1, usually left out) takes the
life out of a standing body: no shifting of weight, no breathing, no looking about. At 1 a body
that stands is as still as a statue, and its two halves match exactly; the templates are made so.

People (`ch.human`: the soldier and everyone in plain clothes) have two things more. `life` (0 to 1, usually left out,
which is 0) is how much one step differs from the next, how often the eyes and the head go to something, how the weight
goes from leg to leg when standing; turns are looked into. `M.setSeed(S, n)`, called once after `createState`, gives a
person ways of their own: the length of the step, how the arms are carried, how upright, how curious. The same
number is the same person, in every language; 0 is the average one. With `life` at 0 every stride is the same, habits
and all, which is what a clip that loops needs. For a live game: `life: 1`, and a number for everyone.

Inputs: `speed` (m/s), `crouch` (0..1), `steer` (-1..1) or `heading` (radians, 0 = +x),
`aim` (world point `[x, y, z]`), `fire`, `armed` (false stows the weapons), `kit`, `reload`,
`look` (a point to look at without aiming at it: the eyes go there, and the head most of the way),
`jump` (`true`, or 0.3 to 1 for that part of the full height), `hit: {impulse: [x, y, z]}`, `die: {impulse}`.

The ground the game gives may end. A body that can jump (`jumpH`) falls off an edge deeper than half its leg
(`fall`), on the arc its speed gives, and lands with `impact: {v, drop, hard}` - the speed, the height fallen, and
how hard that was: 0 up to a jump and a half, 1 from three body lengths. A hard landing is taken deep, hands out,
and stops the body for a moment; what it costs beyond that (a roll, damage, `die`) is the game's to say. A face
higher than half a leg stops the body, on the ground or in the air, with `bump: {x, y, z, over, v}`: the top edge of
the face and how far above the feet it is. `M.grabLedge(S, ch, env, [e.x, e.y, e.z])` catches it. Stairs lower than
that are stepped, down as well as up; at a run two at a time, which going down is a row of short drops.

Sword and shield (`kit: 'sword'`): the sword is held low at the right side with its point up, the
shield upright on the left forearm; put away, the sword is in its scabbard at the left hip and the shield
slung on the back. With `kit: 'longsword'` or `'katana'` both hands are on the hilt.

- `swing: {kind: 'slash' | 'backhand' | 'chop' | 'thrust' | 'rise' | 'draw', target: [x, y, z], pace: 1, go: false}`: one blow. It begins at the ground: the back
  heel, the hips, the shoulders, the arm, the blade, and the front foot lands with it. `pace` 1 is as fast as people are (2: twice that),
  `go: true` lets him go on from where the step took him, instead of back. The next blow may be asked for as soon as the cut is
  done (`S.act.open`) and grows out of what is moving then. `target` is what it should go through: he turns the blow that way and steps as far as it takes (by
  up to half a metre; best from 1.35 to 1.8 m away), and `track` moves it until the cut begins. Without one it goes straight ahead. A sword of your own that is harder to turn is slower. `M.SWINGS` has the
  four of the sword as numbers, `M.BLADES[kit].cuts` those of each: times, the plane of the cut, how far hips and shoulders turn, how long the step is. The `strike` event gives the
  blade as it lands (`hilt`, `point`, and the way the point is travelling); while `S.act.live` is
  true the blade is in the cutting part of the swing, and `pose.props[0]` gives it every step.
- `rise` goes up from below, for two hands. `draw` is a katana's cut out of the scabbard: ask for it together with `armed: true`, when the sword is put away (`S.draw.q` 0). It lands after about a second. A kind that a
  sword does not have is a slash.
- `stance: 'middle' | 'high' | 'beside' | 'low'`: how a sword is held with both hands between blows: the point at the other one's face, above the head (a longsword at the shoulder), beside the head, or low. The feet
  change with it. Left out, it is the middle; it sinks when he has stood for two seconds, and goes up beside his head when he runs.
- `armed` draws a blade and puts it away. `S.draw.q` tells how far: 0 at home, from 0.24 on it slides, from 0.70 on its point is free, 1 in the hand, or in both; only then can he strike. The event `scabbard` has `way`: 0 it begins to slide
  out, 1 the point is free, 2 the point goes in, 3 it is home. `pose.sheath` is what it is drawn from: `{o, dir, up, end, held}`, its mouth, the way it goes, the side the blade's back is on, its end, and how much the
  left hand has it.
- `M.reachOf(ch, kit)`: how far from him a slash lands, without the step: 1.34 m with a sword in one hand, 1.39 with a longsword, 1.14 with a katana.
- `M.BLADES[kit].feet`: how he stands: `front` and `back`, how far each foot is before and behind, `wide`, how far to the side (m), `out`, how far the front and the rear one are turned out (radians), `low`, how deep he is in his knees, `heel`, how
  far the one behind is up. In a blow (`.cuts`): `leg`, the foot that goes with it (0 the right, 1 the left), `load`, how far his weight goes back first (m), `deep` and `side`, how low he is as it lands and how far he leans over, `follow`, how far the
  foot behind is drawn up, `hold`, how long he stays there.
- `block: true`: the shield comes up and across in front of the face and chest (`S.block.x`).
- `near`: what the blade can meet: rounded rods `{a, b, r, what, who, give}` in the world. `M.shapes(ch, pose, who)` gives somebody else as such rods. A post is one of your
  own: `{a: [2, 0, 0], b: [2, 1.8, 0], r: 0.05, what: 'post'}`. `give` says how much it gives way: 0, as steel and shields have it, throws the blade back, 0.15 is a body, 1 lets it through and
  only tells. The event `met` has `kind`, `what`, `who`, `at`, `dir`, `speed` (m/s), `push` (N s: 9 to 22 with this sword) and `give`. `strike` is not sent for a blow that was stopped before it landed.
- `parry: M.coming(other)`: wards off the blow that is on its way (`{at, dir, blade, t}`: where it will land, which way the blade goes there and points, in how many
  seconds; null when there is none). Keep the last one for as long as he should ward, and leave `parry` out for him to stop. `by: 'shield'` or `'sword'` overrides his choice. With both hands on the hilt it is
  always the blade.
- `hit: {impulse, on: 'shield' | 'sword'}`: the other side of `met`: shield or sword is knocked aside, and he gets a part of it.

Work with a tool (`js/tools.js`: `ClioTools(ClioMotion)` in a page, `require('./js/tools.js')(M)` in Node). `kit: 'hammer'`, `'axe'`, `'pickaxe'` or `'shovel'`, for soldiers and for everybody else; `armed` takes it in the hand and puts it
back in a loop at the hip or on the back.

    const at = [3, 0.72, 0], where = M.tools.from(ch, 'axe', { at });               // a log on a block, that is where to stand for it
    M.place(S, ch, env, where.x, where.z, where.heading);
    inp.kit = 'axe'; inp.armed = true; inp.work = { at };                              // from now on, until it is null
    // S.events: { type: 'work', tool: 'axe', kind: 'hit', n: 3, pos, dir, speed: 11.8, mass: 2.2 }

- `at`: what is hit; for a pickaxe and a shovel the ground. It may move: the next blow goes where it is then.
- `into`: which way the tool goes into it. Left out, it is down. `[1, 0, 0]` is a nail in a wall; `[0, -0.35, -1]` a tree, from the side: he stands so that the way into it is to his left.
- `rate`: blows in a second. Left out, a hammer does two, an axe and a pickaxe one in 1.7 to 1.9 s, a shovel is filled every 3.4 s. A hammer that is hurried is lifted less.
- `deep`: how deep it goes in (m): a log that is split through and through is as high as that. `hold`: where the other hand holds what the hammer hits. `to`: where he throws what he digs up.
- `work: true`: at something before him, as `M.tools.spot(S, ch, env)` gives it; `spot(S, ch, env, true)` is a nail in a wall, a tree.
- He works only while he stands. Sent away in the middle of a blow he finishes it, or lets the tool down, and goes.
- `stance: 'shoulder'`: an axe, a pickaxe or a shovel is carried on the shoulder.
- `M.tools.TOOLS` has the numbers: where on it the work is done, where the hands are, how far arms and tool go up, times, feet. A heavier tool of your own (`ch.things`) is slower.
- `ClioTools` also gives what the event `throw` needs for a lump of earth: `vel`, `to`, and `falls`, the seconds till it is there.

Two who fight, in short (`js/fence.js` has all of it, with a mind for each):

    a.near = M.shapes(chB, B.pose, 'b');  b.parry = M.coming(A) || (warding ? b.parry : null);      // the inputs of A and B
    M.step(A, chA, a, style, env, dt);
    A.events.forEach(e => { if (e.type === 'met' && e.who === 'b') b.hit = { impulse: e.dir.map(x => 0.085 * e.push * x), on: e.what }; });
    M.step(B, chB, b, style, env, dt);  b.hit = null;


Travel in any direction: `dir` is the way to go, measured from the way the body faces (radians;
0 forwards, pi backwards, +pi/2 to its right), and `speed` is how fast. With `heading` (or `steer`)
for the facing, that is strafing, backing off and circling. The velocity is steered as a vector,
so going from forwards to backwards slows, stops and sets off again. Backwards is held to half
the speed asked for and sideways to 38%. Stepping sideways, a foot closes up to the other but
does not cross it. Every character has it.

Ground: the game's `env.terrain(x, z)` is given both world coordinates, so the ground may vary
both ways; a function of `x` alone still works.

Ledge grab (soldier): `M.grabLedge(S, ch, env, [x, y, z])` hangs the body by its hands from an
edge at that point, facing the way it faces now (the game decides when: usually when a jump or a
walk brings the chest to a wall whose top is within reach). It returns false for a body that
cannot hang. Hanging, `climb: true` (or `jump`) pulls it up over the edge in about a second and a
half: chest to the lip, weight over the hands, one foot up, then the other, and it stands on top
in ground mode (`top` event). `drop: true` lets go. The edge is taken to run across the way the
body faces. Clips: `hang` and `climbup`; the atlas gives `metres` and `metresUp` for the climb.

Riding: a soldier can sit on any character that has a `saddle` (the horse, the spider mech, the
dragon). The game steps the mount first, then the rider with the mount handed to it:

    M.mountUp(rider, soldier, env, { S: mount, ch: horse });          // false if it cannot be ridden
    M.step(mount, horse, { speed: 9, steer: 0.3 }, style, env, dt);   // the game drives the mount
    M.step(rider, soldier, { aim, armed, fire }, style, { terrain: env.terrain, mount: { S: mount, ch: horse } }, dt);
    M.dismount(rider, soldier, env);                                  // stands beside it, on its left

The rider's hips are held to the seat by a spring, so a trot or a gallop lifts him out of the
saddle and the knees take it up; the feet stay in the stirrups; the back leans with the pace and
stays upright when the mount pitches; in the air the rider rolls with the dragon. The hands hold
the reins (`pose.reins`) or the handles until a weapon is drawn: aiming, firing, reloading, the
sword and throwing all work from the saddle. `die` on the rider throws him from wherever he is.
A saddle is data on the mount: `saddle: { at: [along, up], stirrup: [along, up, side],
hands: [along, up, side], reins: 'bit' | 'neck' | null }`.

Hands and fists (soldier):

| Input | What it does | Events |
|---|---|---|
| `throw: {target: [x, y, z]}` | Overarm throw. The rifle is left to the other hand; a pistol is holstered for the moment. | `throw {pos, vel}`: where the grenade leaves the hand and the velocity that lobs it to the target |
| `pickup: {at: [x, y, z], heading}` | Squat to a crate (centre at `at`; left out, it is taken to be on the ground in front), take the handles, stand up. Needs the body standing still. How deep the squat is follows the height of the handles. | `grab` |
| `putdown: true` | Set the crate down in front. Needs the body standing still. | `putdown {pos, heading}` |
| `guard: true` | Fists up, feet staggered. Weapons are put away first. | |
| `block: true` | Cover up (with `guard`). | |
| `punch: {kind: 'jab' \| 'cross' \| 'hook', target: [x, y, z]}` | One punch. A new one can start before the last has quite finished. | `punch {kind, hand, pos, dir, miss}` at full reach: where the fist is, which way it was going, and how far it is from the target |
| `track: [x, y, z]` | While a punch is on its way out, steer it to this point. | |
| `move: [vx, vz]` | Drift: slow movement in any direction (up to about 1 m/s) without turning to face it. Used while `speed` is 0; the feet shuffle to keep up. | |
| `take: {at: [x, y, z], item, hand}` | Take something small with one hand from that point of the world. What the body does follows from where it is: below the shoulder the back bends or the knees do, whichever costs less (the floor is a squat, a table a lean); above it the body rises on its toes, and higher still it hops, no higher than it has to, and the hand closes in the air. Needs the body standing still with a hand free. `item`: `mushroom`, `teacup`, `book`, `apple`; `hand`: 0 the right, 1 the left, left out the free or the nearer one. Out of reach, the hand comes back empty. `pose.item` is the thing while it is held. | `take` (`pos`, `hand`, `kind`) when the hand got there; `jump` and `impact` if it hopped |
| `place: {at: [x, y, z]}` | Put what is in the hand down at that point, bending or stretching the same way (no hop). Out of reach, it stays in the hand. | `place` (`pos`, `hand`, `kind`) |
| `dive: metres` | A body that is swimming: how far under the surface it wants to be (0: at the surface). It goes down nose first and holds that depth. | |
| `dart: true` | A fish: a hard bend and a burst of speed, once. | `dart` |

While a crate is carried, `pose.carry` gives its centre and axes, speed is held to a walk, and weapons
stay stowed. A knock-down or a ladder drops it (`drop {pos}`). `pose.grenade` is the grenade's place.
The core does not move the grenade after release, or decide what a punch hit: that is the game's job.
`M.place(S, ch, env, x, z, heading)` stands a character somewhere in the world.
The body's place is `S.px`, `S.pz`, its heading `S.h`. Planted feet are kept in world
coordinates, so they stay put while the body moves and turns.

Props and kits are data in `core.js` (`PROPS`, `KITS`): each prop has grip points, a magazine, a
place when held and a place when stowed. `pose.props` lists them with their points. Rounds left
are in `S.ammo`; firing an empty weapon starts a reload. `S.events` reports `fire`, `reload`,
`loaded`, `land`, `jump`, `hit` and `die`; clear it after reading.


## Water, and bodies with no legs

`env.water = function (x, z) { return height; }` (or `null` where there is none) is the water's surface. With it,
a legged body wades: its top speed falls with the depth (most of it by the chest), the bounce goes out of its step
and the height out of its jump, a landing in water is softer (`splash`: `pos`, `v`, `depth`), and from the waist
up free hands are carried above the water. A character with `swim: { v, density }` comes off its feet where the
water reaches its collarbone and is stepped as a swimmer (mode `swim`) until the bottom comes up again: it treads
water when still, crawls when moving, and goes under with `dive`. `density` is its weight for its size against
water's: under 1 it floats with little work, over 1 it has to work to stay up (`S.stats.work`), and knocked down
it sinks. A character without `swim` walks on the bottom.

`CHARACTERS.fish`, `shark` and `eel` are made by `fish(id, label, L, vmax, {...})`: `n` links, `amp` the most a
link turns, `wave` how many waves are on the body (over 1.4 the whole body takes part, as an eel's does),
`stride` the water covered in a beat in body lengths, `deep` and `wide`, `tail` and `fin`, `burst`, `idle`.
Inputs: `speed`, `steer` or `heading`, `depth` (metres above the bottom), `dart`, `bite`, `die`. The pose has
`spine` (n + 1 points from the nose), `fins` (`tail`, `dorsal`, `right`, `left`: each a root and a tip), `roll`,
`swim` (false when it is aground). `S.stats` gives `beat`, `sway`, `St` (the Strouhal number) and `stride`.

`CHARACTERS.snake` and `worm` are made by `crawler(id, label, L, vmax, {...})`: `n` links, `side` (1: a snake's
bends; 0: a worm's squeezing), `thick`, `waves`, `amp`, `head`, `strike`. Both lie along the path the head has
taken. Inputs: `speed`, `steer` or `heading`, `bite` (a snake), `die`. The pose has `spine`, `radii` (how thick
the body is at each point: a worm's changes as it squeezes), `tongue`.

`CHARACTERS.blob` has `blob: { r, stiff, damp, give, hop }`. Inputs: `speed`, `steer` or `heading`, `jump`,
`bite`, `die`. The pose has `pts` (its fourteen points), `r` (their radius), `size` (`long`, `tall`, `wide`),
`eyes`. Events `jump` and `impact`.

Room for the feet: `thick` in a character is its leg's radius at the foot, from which follows how near two feet
may come (`clear` says it outright). `js/test/cross_test.js` checks every body for limbs passing through limbs.

## Animals

The hyena is the first living quadruped. What it adds is data and a few rules, usable for other animals:

- `gait.gallop`: a third gait above the trot (footfall phases, duty, and the Froude number where
  it starts). In it the spine bends (`beast.flex`), the body rocks from hind to fore (`beast.rock`)
  and rises once a stride, highest while all four feet are off the ground.
- `beast`: body half-length, neck and skull lengths, how high the head is carried at rest. The head
  follows `aim`; the neck drops and reaches forward at speed.
- `tail`: where it joins, how many links and how long, its rest shape (`rest`, `curl`), how stiff
  (`omega`, `zeta`), how much softer at the tip (`soft`), how far each link may bend from the last
  (`bend`), how much it sags, lifts at speed, wags at rest and sways with the stride. Each link has
  its own direction and turning speed. A spring turns it to carry on from the link before, so a
  movement at the root runs down the chain and reaches the tip late; and each link swings like a
  pendulum when the body speeds up, stops, bounces or turns. `pose.tailPts` lists the points.
  The hyena's short tail, the raptor's long stiff one and the scorpion's curled one are the same
  code with different numbers; `ctl.pull` drags the chain through given points for a strike.

The raptor is a two-legged animal built the same way (`beast.mid`: the legs hang from the middle
of the body, which lies level, balanced by neck and head in front and the tail behind). It walks on
its toes: the foot's "ankle" is high off the ground, which gives the leg its third segment.

The scorpion (`arthro`) has eight legs stepping in two alternating sets of four, two clawed arms
that drift towards `aim`, and the tail curled over its back.

- `pinch: {target}`: the nearer claw shoots out and shuts; `pinch` event with the claw tip's place.
- `sting: {target}`: the tail rears back, then whips over the head onto the target, as far as it
  reaches (about 1.3 m from its root); `sting` event with the tip's place.
- `bite: {target: [x, y, z]}`: the neck shoots out and the jaws snap; the `bite` event gives where
  the muzzle is and how far from the target.
- `pounce: {target: [x, y, z]}`: a flat leap along the heading, sized so that the jaws come down on
  the target; `pounce` event on landing. It works from a stand or a run.

## The octopus, and swimming

The octopus has no bones. On the bottom each arm is a leg to the gait rules (a tip that is planted,
lifted and planted again, never more than two arms off the ground at a walk) and is posed as six
links of fixed length arching from the body to the planted tip. `pose.arms` lists the eight arms,
seven points each; `pose.mantle` gives the mantle.

- `grab: {target}`: the nearest arm leaves the ground and reaches for the target (0.84 m); `grab` event.
- `ink: true`: an `ink` event with a place and direction; in the water also a burst of speed.

`M.enterSwim(S, ch, env)` puts it in the water and `M.leaveSwim` back on its arms. Swimming is a
mode of its own, like the ladder:

- Inputs: `speed`, `steer` or `heading`, `depth` (metres above the bottom), `ink`.
- It travels mantle first by jets: a squeeze over the first third of each cycle drives it forward
  and drag slows it for the rest, with the thrust sized so that the average speed is the one asked
  for. So the speed surges and sags within each cycle, as a real one's does.
- The arms are eight of the same chains as a tail. Each stroke draws them together and the glide
  lets them spread; hovering, they hang below like a skirt.

This is the first mode without feet on the ground. Flying creatures will use the same pieces: a
cycle that makes thrust, drag, a height to hold, banking, and chains that trail.

## Flying

`M.enterFly(S, ch, env)` takes a character with a `fly` block into the air and `M.leaveFly` puts
it back on its feet. Like swimming, flight is a mode of its own.

- Inputs: `speed`, `steer` or `heading`, `height` (metres above the ground), `aim`, and the
  creature's own attacks (`sting`, `bite`).
- The wingbeat's rate and size follow how hard the wings must work: more to climb or to fly
  slowly, less at speed or coming down. The body heaves with every stroke, the nose follows the
  path, and the body banks into turns. Legs hang or tuck and trail a little. Tails and necks are
  the same chains as on the ground.
- A small flier (`hover: true`, the wasp) can hang in the air. A big one (the dragon) cannot: it
  keeps at least `vmin`, rears up when flying that slowly, and glides with its wings held out
  when fast or descending.
- `pose.wings` gives each wing as two bones (root, mid, tip) and the way its membrane hangs. On
  the ground the wings are folded along the body; the dragon's fold like a Z, so no bone changes
  length.
- `die` in the air starts the ragdoll where the body is, and it falls.

The mantis is built like the scorpion without a tail (`arthro` with `both: true`): four walking
legs, the front of the body upright, and two folded forelegs that strike together at `pinch`.
The wasp is an `arthro` without claws whose tail is its abdomen: it hangs behind and curls round
from below to sting.

## Models from elsewhere

A person made and rigged in Meshy, Mixamo, Ready Player Me, VRoid, Unreal or Blender keeps its own skeleton:

    const G = require('./js/glb.js'), Models = require('./js/model.js')(M, G);
    const model = Models.open(fs.readFileSync('my.glb'));            // measured; model.missing says what was not found
    const S = model.state(env); M.setSeed(S, 7);
    const pose = M.step(S, model.character, { speed: 1.4 }, { ...style, life: 1 }, env, dt);
    const world = model.matrices(model.pose(pose, S), 'world');      // each node's matrix, for the skin

`model.character` is a character with the model's own lengths, so its feet land where that body puts them.
`model.scale` is its size against ours: step it with `dt / Math.sqrt(model.scale)`, and its speeds and places are times
`scale`. A small body lives fast, so a picture is a long step for it: `M.step` makes one longer than 1/30 s (for a creature, longer than
its size allows) in several, and whatever is done once goes with the first. A game with a swarm of small ones pays for that:
crawlers of 1 cm at 30 pictures a second take about twice the time of large ones. Bones are found by their names or, failing that, by where they are; `open(bytes, { map: { head: 'Skull' } })`
names one by hand. `model.bake(clips)` writes clips into the file; from the command line:

    node tools/gaitbake.js person --fit my.glb --seed 7 --out out     # out/my_clio.glb
    node tools/gaitbake.js soldier --fit my.glb --kit rifle --manner "trained man" --weight 1 --out out     # and how it goes about it
    node tools/gaitbake.js --figure --out out                         # the library's own detailed person

If the model has fingers they are used (`js/hands.js`): loose, restless, half closed in a run, fists on guard, open before
they take a thing, and a grip for each kind of thing held. `S.lifeNow` (0 to 1) says how restless empty hands are.

`docs/stage.html` (Model Stage) is all of this in a page: drop a file on it. `js/figure.js` makes the detailed person
it opens with. What was looked into first, and what is not done yet: [`notes/life-and-models.md`](../notes/life-and-models.md).
Models with no skeleton, and any with a body of another kind, go on the templates instead ("Your own art" above).

### The mouth of a creature

A creature on a skeleton of its own (`js/creature.js`) with a bone called `Jaw` opens its mouth when it is told to (`js/mouth.js`):

    M.step(S, model.character, { speed: 0, mouth: 'bite' }, style, env, dt);
    M.step(S, model.character, { speed: 0, mouth: { do: 'reveal', hold: 3 } }, style, env, dt);
    M.step(S, model.character, { speed: 0, mouth: 0.6 }, style, env, dt);

| `mouth` | |
|---|---|
| `'bite'` | back and wide open, forward, shut. The event `bite` comes as the jaws meet: `pos`, `dir`, and `miss` if there was a target |
| `'roar'` | takes breath, then head up, wide open and trembling. The event `roar` comes as it begins, `last` is how long it goes on, for the sound |
| `'reveal'` | slowly: what hangs round the mouth parts, the jaw opens a little, waits, and goes all the way. The event `reveal` comes when it is wide open |
| a number | held open so far, 0 to 1, until it is `null` again |

With `{ do, target, much, hold }` the head turns to `target`, `much` (1) is how big the movement is, `hold` how many seconds a roar or a reveal stays open; `Infinity` until
it is told something else, as `mouth: 0`. A word may stay there: it is done once, and again after a step without it. Large bodies take longer. The feet stay where they
stand, and it can walk or fly meanwhile.

How far a jaw goes is guessed from the skeleton. Better the file says it, and what else belongs to the mouth (fangs, lips, pincers, feelers), in `asset.extras.clio.mouth`:

    "mouth": { "Jaw": { "axis": [1, 0, 0], "shut": -25, "wide": 20 }, "FeelerL1_1": { "axis": [0, 0, 1], "wide": 40 } }

degrees from how each bone is in the file, about an axis of the file. `model.mouth` says which bones take part, and is null where nothing can open. In JavaScript only so far.

## Two characters: the fistfight

`fight.js` is game code on top of the core. Each fighter faces the other (`heading`), keeps its
distance and circles (`move`), steps in for a short combination (`punch`, `track`), and covers up
or steps back when it sees a punch coming (`block`, `move`). A punch lands if, at full reach, the
fist is at the other one's head or body and the guard is not up; the one hit gets `hit`, or `die`
when its health runs out, and gets up again after a few seconds.

    const M = require('./core.js'), Fight = require('./fight.js');
    const ch = M.CHARACTERS.soldier, env = { terrain: x => 0 };
    const F = Fight.create({ M, chars: [ch, ch], env, style, seed: 1 });
    Fight.step(F, 1 / 120);                 // every tick
    F.fighters[0].S.pose;                   // each fighter's pose, as from M.step
    F.log;                                  // hit, block, miss and down, with fist positions

    node js/test/fight_test.js 60 120 v             # four one-minute fights, with the blow-by-blow of the first

## Limits

- Sideways aim has limits: the soldier's torso turns up to 57 degrees, the mech's hull 74, the
  quadruped's head 52; the spider's turret goes all the way round. A target behind the body is let go.
- The reload of two pistols is one-handed at the belt, which is stylised, and both aim at one point. With one pistol the other hand does it.
- Draw order is authored for a side view. With the torso turned far towards or away from the
  camera, arms, the pack and weapons can layer wrongly. Eyes and visors are the exception: on the
  side of a head that is turned away they go behind it.

- Riding: there is no climbing on or getting down (both are switches); the rider does not grip
  with his knees or lose his seat by himself; nothing but the seat joins him to the mount, so a
  mount that rears or rolls takes him with it however steep. Riding is not baked into clips. Only
  the soldier rides.
- The horse's legs have two bones each, like the hyena's. Its pounce is a jump with the head down.
- Flight has no take-off run and no landing flare: entering and leaving the air are switches, and
  the bench cross-fades over them. Wings do not collide with the ground or the body.
- The wasp's knocked-down body props itself on its legs and can twitch for some seconds before
  it lies still.
- The dragon's neck is one bone.
- The scorpion's sting arches over its own back, so a target low and close in front is out of reach.
- In the glTF files the octopus's mantle does not pulse (parts are rigid; the squeeze is in the
  sprite frames only). Knocking the octopus down while it swims is not handled: it is put on the
  bottom first. There is no settling animation between swimming and crawling.
- A tail does not push back on the body: the raptor's balance is drawn, not computed.
- The hyena's legs have two bones each (no separate paw), so the hind leg has a hock but no knee.
- A pounce goes along the heading: turn to face the target first. Nothing is grabbed or held on
  landing; what the pounce hit is the game's decision.
- Blows with a sword: the numbers are for these three; a rapier, a sabre or an axe want their own. A longsword's hands do not cross or change places, and it cuts with one edge at a time. In the moment after a parry blades do not
  slide or bind, and nobody is disarmed. Only the blade of whoever strikes is stopped: his arm can still touch the other one's shield when they stand very close.
- Throwing: the arm's path is authored and the grenade's velocity is solved for the target; it is
  not taken from how fast the hand is moving.
- The crate has one size and side handles. Other loads (a sack on the shoulder, a two-man lift)
  would be new actions.
- Fighting: jab, cross and hook only; no kicks, no grappling. Bodies do not collide: a fist can pass
  through the other one's arm, and what was hit is decided by the game from the fist's position.
  Only the soldier has a fighting stance.
- Backwards and sideways are walks: there is no backwards run, and the feet still roll heel to
  toe when going backwards. The body pitches with a slope along its path but does not tilt on a
  slope across it. On hills, the spider mech's planted feet can sit up to 6 cm into the slope.
  Circling a point by sidestepping drifts inwards unless the game corrects the distance.
- The ragdoll (`die`) moves in the forward-up plane; each joint keeps its sideways offset. That suits
  side-view games and baked clips. For people in three dimensions there is `js/fall.js` (below); for other bodies give the
  skinned skeleton to the engine's own physics.
- `js/fall.js`, `js/rise.js` and `js/stumble.js` know the ground and boxes (`env.things`), not walls or other people: he may
  get up through a table that is not among them. Things do not move when they are kicked.
- A flier from CLIo Rig is always in the air; it does not land or fold its wings yet, though the wings can (`fold: 1`).
  Wings from `js/winged.js` pass through what is worn on the back, and a person takes off with empty hands only.
- The skeleton is not set up for humanoid retargeting (no T-pose, simplified spine).
- Ledge: the soldier only; the edge must be straight across the way the body faces; there is no
  shuffle along a ledge, no jump up to catch one (the game places the grab), and no climb down
  onto a hang. The weapons are put away for it.
- Turning round out of a run makes the body dip for a moment.
- There is no Unreal wrapper yet (Unity, Godot, Blender, C#: `engines/`).

## Knocked down by a force

    const Fall = require('./js/fall.js')(M);              // M: js/core.js, which from then on knows the way down
    const how = Fall.knock(S, ch, env, { push: [240, 0, 40], at: 'chest' });     // N s; 'sways', 'steps', 'staggers' or 'falls'
    M.step(S, ch, input, style, env, dt);                 // as ever; S.mode is 'fall' once he goes down
    for (const e of S.events) if (e.type === 'thud') ...  // each part that meets the ground: { part, hard: m/s, share: of the weight, pos }
    if (S.fall && S.fall.asleep) M.stand(S, ch, env);     // when he lies still

A person of 75 kg: some 60 N s a shove in a crowd, 120 a real one, 250 a tackle. `at` is a place in the world or `head`,
`chest`, `hips`, `knees`; `out: true` knocks him out, and nothing is done to save him; `steady: 2` makes him twice as hard to
topple.

## Up again

    const Rise = require('./js/rise.js')(M);              // after fall.js
    Fall.knock(S, ch, env, { push: [240, 0, 0], up: 1.5, rise: { to: 0 } });     // he gets up when he has lain still for 1.5 s
    Rise.up(S, ch, env, { to: 1.57, way: 'knees', pace: 0.7 });                  // or when the game says so

`to` is the heading he would like to have in the end, `way` is `sit` or `knees` (left out: by how he lies), `pace` 1 is a
grown person. `S.mode` is `rise` meanwhile and then `ground`. In `S.events`: `rise` with the way, `set` for each hand, knee
and foot put down, `up`, and `fetched` for each thing he takes back. `S.lost` holds what still lies on the ground, drawn with
the pose's props; `fetch: false` leaves it there. Knock him again at any time.

## Over what lies about, and on what is wet

    const Stumble = require('./js/stumble.js')(M);        // after fall.js (and rise.js, to get him up again)
    env.things = [{ at: [4, 0], size: [0.2, 0.15, 1.7], yaw: 0.1 }];             // boxes: middle, deep x high x wide in metres
    env.friction = (x, z) => x > 7 && x < 9 ? 0.05 : 0.7; // what the floor holds: 0.7 dry, 0.25 wet tiles, 0.12 oil, 0.05 ice
    Stumble.mind(S, { heed: 0.5, steady: 1, up: 1.2 });   // sees every second thing; gets up after 1.2 s

`S.events` gets `trip` (`leg`, `hard`, `over`: from 1 on he cannot catch himself, `pos`) and `slip`. `heed: 1` sees everything
and walks with care where it is slippery. Without `mind` he sees nothing.

## Thick bodies

    M.bulk(ch, { front: 0.24, wide: 0.27, hip: 0.25, arm: 0.07, top: 0.06 });    // how far the chest reaches to the front and the sides ...
    ch.hull = [[1, 0.21, -0.05, 0.08, 0.02], ...];        // the surface as points that stand out: [part, x, y, z, r], see js/fall.js

`js/model.js` measures both on a model and sets them; `js/bake.js`'s `hull(ch)` gives the surface of the library's own bodies.
Without them a body is held to be as slim as the stand-in, and lies on balls at its joints.

## What it weighs

    const style = { ..., weight: 1 };                     // how much of what is carried is felt: 0 none, 1 all
    ch.mass = 90; ch.burden = { back: 18, body: 25 };     // kg: himself (75 if left out), a pack, armour
    ch.things = { rifle: { len: 0.72, mass: 4.9, com: [0.30, -0.03], grip: [0.20, -0.07], fore: [0.45, -0.04] } };     // a gun of his own
    M.step(S, ch, { speed: 1.4, armed: true, low: 1 }, style, env, dt);          // low: the muzzle down while there is nothing to aim at
    M.step(S, ch, { pickup: { mass: 25 } }, style, env, dt);                     // what the crate weighs

Every thing in `M.PROPS` has a `mass` in kg, a balance `com` (along it and up, in metres, as `grip` and `fore` are) and, for a gun,
`feed`: how much of the mass is what it is loaded with. Numbers left out of `ch.things` stay the built-in ones.

## A shot pushes back

With `style.weight` a shot goes through whoever fires it. The gun's `kick` (m/s, the speed it would fly back at if nobody held it) times its mass is
the push: 6 N s for a rifle, 13 for a shotgun. It tips the trunk back, turns the shoulder with the gun away, takes the hips along, and
the head follows. Who aims stands to it: one foot ahead, knees bent, leaning in, as much as the gun asks for. In a burst he leans further and comes
forward when it stops; what is more than he can stand sends him a step back.

    ch.things = { shotgun: { kick: 6, rise: 14 } };       // a heavier load: how fast it kicks (3.4), how fast the muzzle climbs (rad/s, 10)
    S.recoil                                              // { q: how much he stands to it, b, s: his hips, l, t: his trunk, n: his head, f: the mean push in N }, or null

    M.step(S, ch, { kit: 'pistol', armed: true, aim, fire }, style, env, dt);     // one pistol in both hands; 'pistols': one in each

## Along the sights

Who aims a rifle or a shotgun has its butt in the hollow of the shoulder and his eye behind the sights. Five numbers of the gun say where:

    ch.things = { shotgun: { butt: -0.092, eye: 0.024, near: 0.53, pump: 0.105, each: 1.0 } };
    // butt: how high on its rear end the middle of the butt plate is; eye: how high above the bore the line of sight runs; near: the nearest place
    // along it for the other hand (fore: the furthest); pump: how far the fore-end goes back (m); each: seconds to load one round

`shoulderHold` in `core.js` tries where the hand can hold and how far the trunk has to turn, and takes what leaves the elbows most room. A model's own
measures come with it (`pocket`, `nape`, `face` from `js/model.js`). In the pose: `S.pose.cheek` (0 to 1, how far the head is down at the gun),
`props[0].work` (how far back the pump is, in metres), `props[0].load` (the other hand has a round). Events: `pump` with `way` 0 (back; `spent`: a case
comes out) and 1 (home), and `loaded` after every single round. `fire` breaks the loading off.

## Walks like

    M.manner(S, 'trained man', 1);                        // 'man', 'woman', 'trained man', 'trained woman', null; how much of it, to 1.5
    M.manner(S, { width: 1.4, out: 0.15, fist: 0.5 });    // or numbers over the average person's, see core.js

## A gun of your own

    const Thing = require('./js/thing.js');
    const t = Thing.read(pos, idx, { len: 0.72 });        // the model's corners (x y z ...) and faces, in any place, turned any way; or like: 'shotgun', mass, flip: true, muzzle, up, grip, fore
    ch.things = { [t.like]: Thing.numbers(t) };           // t.like: pistol, rifle, shotgun, launcher or chaingun
    // t.m puts the model where the thing is: a corner of the model times t.m is a point in the thing's own measure

What it goes by: the longest way through it is the barrel, the thin end the muzzle, what hangs from it the grip, the magazine and the
stock's toe. The rear end is the butt plate, what stands highest over the grip the sight. How heavy it is follows from its size, as a guess. Whether something is a rifle or a shotgun cannot be seen from its
outline: say so with `like`. [CLIo Rig](https://github.com/eryxgames/clio-rig)'s command `thing` does the same to a file, makes it light,
and writes what it found into it.

### How it is held

`Thing.read(pos, idx, { grip: [0.31, -0.05], fore: [0.62, 0.01], butt: 0.02, eye: 0.11 })` puts the right hand, the left hand, the shoulder and the line he looks along where you want them, in shares of its length from the rear end and up from the barrel.
For a tool it is metres from the end of its handle: `ch.things = { axe: { hands: { left: 0.04, far: 0.62 } } }`, with `near`, `high` and `carry` for where the right hand comes to as it strikes, lifts and carries. Model Stage shows the thing from the side
under "Hands", with a mark for each of these to be dragged, and "Copy the numbers" gives this text.

### Where its shots come out

    t.bores                                               // [[along, up, to the right], ...] in metres; t.found: those found on the model
    Thing.read(pos, idx, { bores: [[1, 0.06, 0]], salvo: 1 });      // set by hand, in shares of its length; salvo: how many go off with one shot
    M.muzzles(ch, S.pose.props[0]);                       // where the last shot came out, in the world; with true: all of them

The gun is looked at from the front, and its surface filled with water: what holds some is a hollow. Round hollows near the front end,
of about one size, are its barrels. A gun whose muzzle is closed has one, at what stands out furthest. Several barrels take turns, or `salvo` of them
go off together. The event `fire` has `bore`, the number of the barrel. A silencer with an ornament in front, or a scope as wide
as the barrel and as far forward, can be taken for one: set it by hand then. Model Stage shows the gun from the front, and a tap puts a muzzle
there or takes it away; "Save the weapon" writes them into the file.

## The motion filter

    require('./js/ease.js')(M);
    const style = { ..., ease: 1 };                       // 0: the pose as it is worked out
    M.step(S, ch, input, style, env, dt);                 // S.pose is the smooth one, S.raw the other

Where a part breaks into another movement than it was in, the filter takes the break as an offset and lets it wear off,
critically damped, over about a tenth of a second. Nothing is averaged, so nothing comes late. What is meant to be sharp is told from what is
not by the events of the same step: a shot, a blow, a landing. Planted feet and hands on something are left alone. It works on a
pose, and for a model's own bones on their turns (`M.easeTurn`).

What to look at first when a movement jerks: whether every picture gets the same share of time. A fixed step that does not fit
into the time between two pictures shows as a jerk that no filter in the motion can mend.

## Wings for a body that has none

    const Wings = require('./js/wings.js')(M), Winged = require('./js/winged.js')(M, Wings);
    Winged.wear(S, ch, { kind: 'feathers', span: 4.6 });  // or 'dragon', 'bat'; null takes them off
    M.step(S, ch, { speed: 3, height: 0.8 }, style, env, dt);
    const [right, left] = Winged.dress(S, ch, env, dt);   // after each step: { p, n: corners and normals, joints }
    Winged.takeOff(S, ch, env);  Winged.land(S, ch, env); // people; S.mode is 'soar' in the air

`Winged.form(kind)` has what stays the same for the graphics card: `index` and `color`. The corners are laid anew from the
joints in each step, in the world's own measure, so there are no weights and nothing to skin. For a character of the core that
flies (`ch.fly`) `dress` follows the core's flight and leaves its pose alone.

## On wheels

    const W = require('./js/wheels.js')(require('./js/glb.js'));
    const m = W.open(bytes);                                   // null if it has no wheels, or does not stand on them
    const S = W.create(m.vehicle, env, { x: 0, z: 0, h: 0 });  // env.terrain(x, z): how high the ground is
    // every frame
    W.step(S, m.vehicle, { speed: 4, steer: 0.3 }, { life: 1 }, env, dt);
    const nodes = m.world(S);                                  // where every node of the file is now, 4 by 4

`speed` is what it is to come to (less than nothing: backwards), `steer` from -1 (left) to 1, or `heading` for where it is to go. `brake: true` brakes as hard as the ground holds, `jump: true` jumps, `crouch`
lowers it, `push: [x, y, z]` (newton-seconds) shoves it, `aim: [x, y, z]` is what its turret looks at. `S.events` has `air`, `land`, `stop` (a spring at its end), `skid`, `scrape`, `bump` and `over`; empty it yourself.
Several of them: `W.apart([{ S, V }, ...], dt)` after their steps, so that none goes through another, and `ClioGroup.steer(who, places, { drives: m.vehicle.base, ... })` for a group that keeps its order as wheels can.

**What it finds in a model** by the names of the bones: a wheel is the first bone of a line with `Wheel` in it, and begins in the middle of the wheel. Its size is measured on its skin. What is between it and the body is the arm it hangs on and
the hub it steers with. A spring (`Shock`, `Spring`, `Damper` with the same side and number) is turned towards its arm, a rod on the arm slides into it, a `Turret`, `Neck` or `Mast` looks about, `Antenna` and `Aerial` whip, `Brush` goes round
and stays on the floor. What a file says itself (`extras.clio.vehicle`, from a recipe's `"drive"`) goes before what is guessed. Without a model, `W.vehicle({ wheels: [{ at, r, w, steer }], lo, hi, mass })` is enough.

**Clips** for an engine that cannot ask the ground: `W.bake(m, W.record(m), { keep: true })` writes `idle`, `drive`, `rough`, `left`, `right` and `jump` into the file, each of them driven and then closed. They stay in place; `extras.speed`
is how fast the ground goes by, `extras.turn` how fast it turns (radians a second).

**Two wheels in a line** are a motorcycle. It keeps itself up as a real one does, by steering: to go right, its front wheel goes left first, it falls to the right, and is caught there. It lies in a curve as far as its speed and the curve ask, at most `bank` radians (0.76). Slow, whoever sits on it holds it; standing
it leans on his foot, or on its stand. Brakes and engine never lift it over a wheel. Before an edge that stops it, it makes a little hop.

**No wheels, and `hover: 0.35`** (or a bone called `Hover...`): it rides on that much air, keeps clear of steps and kerbs by looking ahead, goes round a curve only because it leans, and slides on a little. `jump: true` and, for flying, `height: 6` (metres over the ground); without `height` it comes down again.

**What it is not.** The body is one rigid piece on springs, a tyre is a ring that holds or slides, and there is no gearbox. It is made to look right and never to fall over its own sums. A racing game has its
engine's vehicle for that. In C, Python and the plug-ins none of it is there yet. A step of a four-wheeled drone takes 0.07 ms, its bones 0.02 ms, in Node on one core.


## Riding

Somebody of the core on a motorcycle or a hovercycle (`js/rider.js`):

    const Rider = require('./js/rider.js')(M);                 // M: js/core.js
    const V = m.vehicle, X = W.create(V, env, {});             // the machine, from js/wheels.js; V.rider says where he sits
    const S = M.createState(ch, env);
    Rider.sit(S, ch, X, V);
    // every frame: first the machine, then he
    W.step(X, V, { speed: 12, steer: 0.3 }, style, env, dt);
    Rider.step(S, ch, X, V, { look: [x, y, z], armed: true, aim: [x, y, z], fire: true }, style, env, dt);
    // S.pose, S.events: as on foot
    Rider.off(S, ch, env, X);                                  // he stands beside it

He goes with the bank a little later than the machine, lets it lie down under him when it is slow, keeps his head nearer to level (at 39 degrees it is over by 13) and looks into the curve before it comes. When it brakes his weight goes onto his arms, over bumps his knees give, in a jump he stands on the pegs. Standing, one foot comes
down; on air it stays where it is. By himself he looks at the road, into a mirror, over his shoulder; with `look` where he is told, and for what is behind him he lets go with one hand.

`armed` takes the pistol from the hip, with the hand that gets there: `aim` ahead and to the left is for the left hand, to the right for the right one, straight behind for either (`hand: 'left'` or `'right'` if you want it so). The other hand stays on the bars, and lets go only to load. `fire` lets off when he is on it. Civilians carry no weapons, here as on foot.

`V.rider` is `{ seat, bars, pegs, fork: { at, way } }`, places in the model in metres, of bars and pegs the left one. A recipe brings it along; in any other model with two wheels in a line, or one that hovers, it is guessed from the shape. `Rider.bars(X, V)` says where the grips are now.

## Tentacles

    const T = require('./js/tentacles.js')(require('./js/glb.js'));
    const m = T.open(bytes);                                   // null if it has no arms (bones called Tentacle1_1, Tentacle1_2 ...)
    const S = T.create(m.character, env, { x: 0, z: 0, h: 0 }); T.setSeed(S, 7);
    // every frame
    T.step(S, m.character, { speed: 1.2, steer: 0.2, hunt: true }, {}, env, dt);
    const nodes = m.world(S);                                  // where every node of the file is now, 4 by 4

`env.terrain(x, z)` is the height of the ground. What else there is to hold on to is asked for as it goes: `env.holds = (p, far) => [{ a, b, r }, ...]`, rods near `p`: beams, pillars, branches, the edges of a wall. `env.items` are the things it may take, `[{ p, v, r, m }]`: a place, a speed, a radius, a weight. They fall, roll and are carried
here. One with `pulled: (at, force, h) => ...` is moved by you instead: that is how it takes somebody, with `Fall.tug(S, 'hips', force)` and `Fall.held(S, 'hips')` of `js/fall.js` (the stage does it in `bench/swarm.js`).

`speed` and `steer`, `heading` or `to: [x, y, z]` say where it is to go; `hunt: true` (or the number of an item) makes it strike at what comes within reach; `toss: true` throws what it has, `let: true` drops it, `swallow: true` lets a buried one pull it under the ground; `leap: true` leaps, `push: [x, y, z]` (newton-seconds) shoves it, `calm` from 0 to 1 takes
its restlessness away, `high` is how high it carries itself (1).

**How it goes** is `m.character.style`, and can be changed while it lives: `crawl`, `haul`, `stilt`, `tumble`, `ooze`, `lurk`, `buried`. With it `nerve`, `stretch`, `firm`, `vmax`. Any body can be told any of them; `T.STYLES` has the numbers behind each. Without a model, `T.character({ style: 'haul', arms: 16, L: 1.7, r: 0.36, spread: 'ball' })` is enough, and `S.pose.arms` has the line and the
thickness of each arm.

**Where its arms may go.** An arm can point anywhere, also back into the body it grows from. That does no harm to something soft; out of a shell or a trunk it looks wrong. A file may say how its arms sit on the body, in `asset.extras.limits`. Then each leaves the body the way it grew, stays out of its hard parts, and goes only after what lies on its own side:

    "limits": {
      "body":  [{ "bone": "Body", "shape": "disc", "at": [0, 0, 0], "axis": [0, 0, 1], "radius": 1.55, "half": 0.75 },
                { "bone": "Body", "shape": "tube", "from": [0, -0.9, 0], "to": [0, 0.1, 0.2], "radius": [0.71, 0.56] }],
      "limbs": [{ "name": "Tentacle1", "bone": "Tentacle1_1", "parent": "Body", "dir": [0, 0.1, 0.99], "spread": 0.3, "inside": 0.66 }]
    }

Metres and radians. What is in `body` is seen from `bone`, `dir` from `parent`, the bone the arm hangs on. `dir` is the way its first link points at rest, not the line from its root to its tip. `spread` is how far its base may turn from that: about 0.3 inside a mouth, 0.45 on a head, 0.6 for a bunch that hangs. `inside` is how much of its length lies in flesh: so far it keeps to `spread`,
further on it bends as it likes and is outside the body. At the distance d from its middle a disc is `half * sqrt(1 - (d / radius)^8)` thick to either side; a tube has flat ends. All `body` parts go with the body as one. Without `limits`, or with `T.open(bytes, { limits: false })`, arms go anywhere, as before. Without a model: `T.character({ ..., limits: { body, limbs } })`, one limb
for each arm in their order, seen from the middle of the body. Arms of a buried one come out of the ground and have no such limits.

**What it gives back**: `S.pos`, `S.vel`, `S.v` of its middle; `S.held`, the number of what it has; `S.events`, to be emptied by you: `shoot`, `grip`, `letgo`, `miss`, `catch`, `toss`, `land`, `leap`, `emerge`, `sink`, `tap`, `thud`, each with `arm`, `pos`, `hard`, `what`.

**What is real in it.** Nothing moves the body but the pull and push of its arms along themselves, its weight, the ground, and what it carries. What they can give together is worked out 120 times a second, with a limit for each. Where that is not enough it hangs, slides or falls. Arms keep their volume, hold where they took hold, and never turn faster than flesh can. What is not: it keeps its back
up with a strength of its own, its arms go through one another, and an anchor never gives way.

**Clips** for other engines: `T.bake(m, T.record(m), { keep: true })` writes `idle`, `move`, `strike` and, for a buried one, `up`. Every bone keeps its shape and is only turned, moved and made larger or smaller as a whole, so they play anywhere. In C, Python and the plug-ins nothing of this is live yet. A step takes 1 to 2.5 ms in Node on one core, its bones 0.1 to 0.4 ms.

## Sound

    require('./vendor/ballistic/engine.js');
    const Foley = require('./js/foley.js')(globalThis.BFX);
    const foley = Foley.make({ nature: 'insect', floor: 'dirt', space: 'forest', mass: 40, legs: 6 });

    // in the loop of a game: tell it what happened, play what it answers
    for (const e of foley.hear({ t: now, type: 'land', leg: 2, nr: 2, nrs: 3, down: 0.6, speed: 0.8, x: 0.1, far: 5, floor: 'gravel' })) {
      const s = foley.sound(e.key, e.i);      // { ch: samples at 48 kHz, hit: where in it the moment is }, made once and kept
      play(s.ch, { at: e.t - s.hit / e.rate, gain: e.gain * foley.level(e.key), pan: 0.6 * e.x, rate: e.rate });
    }

What goes on wheels is heard from a mark of the type `roll` ten times a second (`speed`, `turn`: how fast its wheels turn in m/s, `pull`, `load`, `slip`, `on`, `size`) and one of the type `wheel` for every knock (`kind`: `land`, `stop`, `bump`, `scrape`, `over`; `hard`). What arms without bones do is heard from marks of the type `arm`, with `kind` the event of `js/tentacles.js`, its `hard` and `what`, and `size`, the length of an arm.

`e.send` is how much of it the space hears against how much is heard directly, `e.cut` a low-pass in Hz (0: none). A person's
`shoe` is `bare`, `soft`, `hard`, `boot` or `armour`. A `fire` sounds as the `kit` does (`rifle`, `pistols`, `shotgun` ...). `floor` in a mark is what is under that foot, so that a body can walk from wood onto gravel. `foley.echo()` is the space as an
impulse response. `foley.score(marks, seconds)` and `foley.mix(events, seconds)` make a loop of it. A film's sound from its
cue sheet:

    node tools/foley.js film.cues.json --video film.mp4 --nature beast --floor concrete --space cave
