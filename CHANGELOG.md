# Changelog

## Unreleased

A second pair of wings, and more than eight legs.

- **Four wings** (`js/wings.js`, `js/creature.js`): a creature with the bones `WingR2_1` ... and `WingL2_1` ... behind its first pair beats both, as dragonflies do. Hanging still the hind pair is half a beat ahead, under way about a quarter; climbing, setting off and turning hard all four beat together. So that the pairs do not meet they are spread like an X. Until now the second pair was held still.
- **How far a flier rears up** when it hangs still can be set: `asset.extras.clio.rear` in the file, `rear` when it is opened, in radians. Its face stays to the front, its arms hang and its tail curls.
- **More than eight legs**: every leg has a rhythm of its own (`setSeed` in `js/core.js`, and in Python). With more than eight, every position was not a number as soon as the body had any life. Bodies with up to eight legs move exactly as before. The C library still takes eight at most.
- In JavaScript only so far, but for the legs.

Creatures open their mouths.

- **Bite, roar, show slowly, or stay open** (`js/mouth.js`, new): `inp.mouth` is one of `'bite'`, `'roar'`, `'reveal'` or how far it is to be open, 0 to 1. Head, neck and body go with it, the feet stay. The events `bite`, `roar` and `reveal` say when the jaws meet, for how long it is loud, and when all of it is seen. With a `target` the head turns to it. Before, a creature's jaw only went with its breath.
- **Any creature with a bone called `Jaw`**, walking or flying. How far it goes, and which fangs, pincers or feelers take part, the file may say in `asset.extras.clio.mouth`.
- **On the Model Stage**: Move, *Its mouth*.
- A creature that is not told anything moves exactly as before. In JavaScript only so far.

Tentacles stay out of the body they grow from.

- **Where arms may go** (`js/tentacles.js`): a file can say in `asset.extras.limits` the way each arm grows, how far its base may turn from that, and which parts of the body are hard (discs and tubes). Arms then no longer fold back through a shell or a trunk, and a creature strikes only at what lies on the side its arms come out of. `T.open(bytes, { limits: false })` turns it off.
- Creatures whose files say nothing of it move exactly as before. In JavaScript only so far.

## 0.54.0

Creatures of tentacles.

- **Only their arms move them** (`js/tentacles.js`, new). An arm is shot out, takes hold of the ground, a pillar, a beam, a thing or somebody, and then pulls by getting shorter or pushes by getting longer. What all of them can give together is worked out at every step; where it is too little the body hangs, swings, slides or falls, and its speed stays with it. What gets longer gets thinner.
- **Seven ways of going**, for any such body, also changed while it lives: it *creeps* like an octopus, every arm for itself; *flings itself* after arms shot far ahead, leaps, and swings where there is something above it; walks *on stilts* made of bundles of arms; *tumbles* over its own arms like a wheel without a rim; *flows* in slow beats; *lurks* where it grew and strikes;
  or stays *buried*, and only its arms come up through the ground, round what they are after, feel for it and drag it down. How restless, how stretchy and how soft it is can be set.
- **Things and people**: they catch crates, stones, logs and balls, carry and throw them. Somebody who is caught falls, is dragged, lifted and dropped as a body of his weight is, gets up again and runs. What is too heavy is not lifted: it draws itself nearer.
- **On the Model Stage**: Move, *Its arms*. What there is to catch, pillars and beams to swing from, leap, throw, let go. Groups.
- **In recipes**: `"like": "tentacles"`, the shape `"arms"` (suckers, hooks, rings, bands, a club, tips that glow), a ball on every lump with `"ball": "Core"`, and `"drive": { "style": ... }`. Seven new examples: **Tide creeper**, **Hook slinger**, **Fog walker**, **Lantern burr**, **Cellar bloom**, **Red chalice**, **Under garden**. A chapter in the guide. Any `.glb` with bones called `Tentacle1_1`, `Tentacle1_2` ... works too.
- **Clips for engines**: `idle`, `move`, `strike`, `up`, in the file with "Save with clips" and from `tools/recipe.js`.
- **Somebody who is down can be pulled**: `Fall.tug` and `Fall.held` in `js/fall.js`.
- **Their sound**: wet where they take hold, a small kiss where they let go, earth where they come up. Measured, not listened to.
- **Videos**: it hunts, from below, from beam to beam, takes and throws, on stilts, rolls, calm and restless.
- "Brake hard" no longer stays on when another model is opened.
- In JavaScript only so far.

## 0.53.0

Somebody to ride them: a motorcycle and a hovercycle.

- **A motorcycle** (two wheels in a line, `js/wheels.js`) keeps itself up by steering: to go right it first steers left, falls into the curve and is caught there. It leans as far as its speed and the curve ask, dives when it brakes, goes over rough ground, kerbs and stairs, jumps, and stands on its rider's foot.
- **A hovercycle** rides on air. It has only its lean to turn with, keeps clear of steps and ramps by looking ahead, jumps, and flies as high as it is told, up there as over the ground.
- **The rider** (`js/rider.js`, new) goes with the bank and keeps his head nearer to level, looks into the curve, takes the brakes with his arms and the bumps with his knees, puts a foot down. He looks behind him, and takes the pistol with the hand that gets to where he aims: ahead, to both sides, behind, while the other hand steers. Hands and feet are where they belong to the millimetre.
- **On the Model Stage**: Move, *Rides*. Where he looks, what he shoots at, a view that turns with him, take off and land. Groups ride together. Any `.glb` with two wheel bones in a line, or one called `Hover`, is ridden as soon as it is opened.
- **In recipes**: `"like": "motorcycle"` and `"like": "hovercycle"`, and in `"drive"` the words `bank`, `sound`, `seat`, `bars`, `pegs`. Two new examples, **Night courier** and **Dune skimmer**, a small scooter in the guide, and ready pieces for a fork and a handlebar. Wheels that are seen from both sides have rims on both.
- **Their sound**: an engine that goes up through its gears and ticks over when it stands, and rotors. Measured, not listened to.
- **Painted surfaces**: faces that turn away from their piece of the map get one of their own. On some models a few hundredths to a third of a percent of the surface had its grain the wrong way round.
- **Videos**: from curve to curve, shooting over the shoulder, the hovercycle jumping and flying.
- In JavaScript only so far, as all that goes on wheels.

## 0.52.0

Bodies on wheels that feel the ground, a bar of icons for the stage's panel, and marks to drag for how a thing is held.

- **On wheels** (`js/wheels.js`): every wheel finds the ground under it, has a spring and a damper of its own, steers, and turns as far as it has really come. The body noses down when it brakes, leans out of a curve, climbs a step one wheel after the other, jumps, lands, is shoved, stays where it is parked on a slope and gets back onto its
  wheels. A turret stays level and looks about, antennas whip, springs and rods follow the arms. On flat, rough and stepped ground and on hills, dry, wet or icy. The look of driving, not a model of a tyre. In JavaScript only so far.
- **Any `.glb` with a bone for each wheel** is driven on the Model Stage as it comes (three wheels at least, each bone beginning in the middle of its wheel). The street sweeper, too: what it did in its clips it does live, and its clips are still there.
- **In recipes**: `"skeleton": { "like": "vehicle" }` with arms, hubs, springs and a turret; the shapes `"wheel"` (blocks, ribs or plain, rim and spokes) and `"spring"`; `"drive"` for weight, speed, steering and travel. A new example, **Ridge scout**, a drone on four wheels. A chapter in the guide, with a whole small example and six ready pieces.
  Wheels and springs count in `"faces"`.
- **Clips for engines**: `idle`, `drive`, `rough`, `left`, `right` and `jump` are driven, closed and written into the file ("Save with clips", `tools/recipe.js`).
- **Groups on wheels** come over as they drive, wait for their place, and push each other off where they touch.
- **Their sound**: tyres by speed and floor, the motor, a slide, every knock. Measured, not listened to.
- **Videos**: over rough ground, a jump slowed down, it brakes.
- **The clip check** finds wheels that do not turn, turn backwards or too fast for their clip, in any file.
- **The stage's panel in eight parts** under a bar of icons: Model, Recipe, Move, Life, Hands, Falls, Sound, Video. Keys 1 to 8. A dot says that something in there is on; what does not suit the body is pale, and says why.
- **How a thing is held** (Hands): a tool or a gun from the side, with marks for each hand, the butt and the eye, to be dragged. He takes hold there at once. Your own gun keeps its marks in the saved `.glb`. In code: `gripLow`, `butt` and `eye` for `ClioThing`, `ch.things.axe = { hands: {...} }` for tools.

## 0.51.0

Models from recipes come to life, each in its own way, and wheels that roll.

- **Life for a file's own clips** (`js/alive.js`): the Life slider works for them now, also for bodies without legs, for which it was hidden. Everybody plays the clip in his own time, looks about, breathes, lets tail and ears go their own way, and now and then does another clip of the file that is done once. At 0 it is the clip as it is in the file, and all are in step.
  Feet and wheels stay where the clip has them. A clip that does not end where it began is never done besides.
- **Number and group** are there for these bodies, too.
- **Creatures in a group**: five that stood were one, five times. Each has a pace, a way to carry its head and tail and a time of its own, by its number, and shifts its weight while it stands. What has no head looks about with all of itself. Number 0 is as before, but for the weight.
- **The street sweeper** rolled its left wheels backwards, and its right ones not at all. All four roll with the way it goes, and the brushes sweep inwards.
- In recipes: `"drive": true` for a wheel: it turns as far as the clip's speed asks, on both sides. `"mirror": true` beside a movement: the other side does the same. What goes round on one side only, a wheel that rolls backwards and one that slides are said in the report, with what to write instead.

## 0.50.0

Groups that keep their distance, recordings as long as you like, more recipes with ready pieces, and elbows and legs that stay out of the body.

- **Groups** (`js/group.js`): the nearest and the furthest that two neighbours may stand, from middle to middle; and how they go together: loose, line, column, wedge, ring, a box or an oval, as wide and as deep as you set. If they do not all fit into the outline, it says how many do. They keep it while they walk and turn: who is
  beside the leader turns with him, who is behind goes where he went. On the Model Stage with a plan from above; on the Gait Bench the crowd has the two distances.
- **Record** (Model Stage, top bar): takes what is on the stage, with its sound, for as long as you like, while you change figures, tools and moves; the panels are not in the picture. With "Make a video" open it takes the film's shape, headline and logo. Saves an `.mp4`. Works in browsers that can encode video themselves (WebCodecs).
- **Elbows**: what is held near the body is held with the upper arm by the ribs. The elbow stuck out by 30 to 57 degrees, and the forearm turned where it leaves the elbow; it is shared along the arm now. In JavaScript, C and Python.
- **Longsword beside the head**: the hilt is held a little further out and forward, so that no forearm goes through the chest. The same for the high guard.
- **The log waits for the axe**: it split when the swing began to come down, a metre and a half too early. It splits when the edge is in it; chips from a tree and from the ground fly at the blow, too.
- **Legs that stay out of the body**: the walk of a many-legged body minds the whole surface of the trunk, also where a leg begins inside it. The kettle's middle legs went 9.5 cm into it, now under 1 cm. In recipes each pair of legs can have its own `width` and `stance`: `"width": [0.36, 0.45, 0.36]`.
- **Your own weapon stays in the hands** when you change the figure, and the figure is not taken for a weapon any more. A `.glb` without a skeleton that is opened as a figure is asked about: is it a weapon?
- **The ball at the hip** was the soldier's grenade on its belt. It is drawn in the hand and in the air only.
- **Six more recipes**: night baker, brass diver, post heron, ribbon snake, milking stool and street sweeper; twelve in all. A long apron still lets a knee through when he runs.
- **Ready pieces for recipes**: thirty of them, in the guide ([`docs/recipes.md`](docs/recipes.md)) and on the Model Stage under "Paste or write one": hair, hats, a backpack, a robe, horns, rust, camouflage, a wave, a bow, a leap. Only those that suit the body are shown, one press puts one in, another takes it out again. The bones are listed to press, too, and a mistake in
  the text marks its line.
- In recipes: `{ "spin": 2 }` for whole turns (wheels, brushes, keys), and `{ "wave": [...], "times": 2, "mid": [...] }` for a hand that goes to and fro.
- The narrow side of cloth made from a recipe (the hem of an apron) is lit as what it is; it was shaded as if it looked to the front.
- **The look over clips** finds limbs that go into the body, and says how far.
- Blender: live bodies made with `Body` or `Fast` stopped with "name 'cm' is not defined" when they had something in their hands (since 0.46.0). They work again.
- Not in C and Python yet: groups, and the fit of legs to a surface.

## 0.49.0

Letters and a logo of your choice in films; and robots with large feet, toys, and swarms of small bodies.

- **Model Stage, "Letters"** (under "Make a video"): the font, size, weight and capitals of the headline and of the small text, shown in the film's frame at once. The list shows your own words in each of 22 fonts (Big Shoulders Display and Gemunu Libre first), from Google Fonts. "Add a font
  file" takes .ttf, .otf, .woff and .woff2 (they can be dropped on the page, too); any other font by its name, from the device or from Google Fonts. What is chosen stays in this browser for the next time; a font file never leaves it.
- A size is the same height in every font: the capitals of a headline are as high in Fraunces as in Big Shoulders, so that a change of font shows the font. The number beside it is the font's own size in pixels of the film. A headline takes three lines if it is made larger than a fifth over the usual.
- Small letters with tails, and capitals with hooks and rings (Ř, Ů), get the room they need between the lines. If a font lacks a letter of your words, its name and the letter are said.
- **Another project's logo**: "Another project" under "Name and background" takes an .svg, .png, .jpg or .webp (or drop it on the page), with a size, a line under it and a source line of its own. Empty margins are cut off, so that it stands where the words begin. A logo that is a plain
  shape takes the colour of the letters, so it is seen on the light and on the dark background.
- Films in which nothing of this is changed look as before, point for point.
- **Large feet and wide hips**: the lengths of a model's feet and the width of its hips were cut to a person's, so a mech walked with
  its soles in the ground (up to 6 % of its height). They are taken as they are now, in Python too.
- **Arms that end in guns**: a model with a forearm and no hand could not be opened.
- **Small bodies**: a person of 30 cm at 30 pictures a second, one of 5 cm at 60, and creatures under some 10 cm came apart, because a
  picture is a long step on their clock. `M.step` (`cm_step`, `step`) makes a step longer than 1/30 s in several; so does a picture that
  is late, for a body of any size. People and the library's own animals at 30 pictures a second or more move as before, number for
  number.
- **Small creatures made about their middle** stand on the ground, not in it.
- **Clips in a file** (`model.bake`) take as long as the body's size makes them: a walk of 1 s for a person is 2.3 s for one of 9 m and
  0.2 s for one of 5 cm. They were as long as a person's, whatever the size.

## 0.48.0

What a character from a recipe is made of, and what is painted on it.

- **Material**: a word on a part or on a single shape. Cloth, knitted wool, leather, fur, skin, wood, bark, metal, rust, stone, clay, scales, feathers: colour, grain, roughness and metal, along the bone and round it, so scales and fur lie towards the hand whichever way the arm is held.
- **Paint**, layer over layer: stripes (round, along, level, wild), checks, dots, spots, fades, worn edges, dirt in the hollows and up from the ground; letters; and any shape painted on instead of built, for cheeks, mouths, visors and patches, pressed on from one side however deep the
  surface lies. Each can be kept to some bones or to the inside of a shape. A shape with a colour of its own keeps clear of patterns.
- **No seams, and nothing to say about the map**: the surface is cut and packed by itself (`js/unwrap.js`), and each point of the picture is worked out from its place on the body (`js/paint.js`), so patterns run on over the borders.
- In the file: colour, normal, roughness with metal and shade, and glow as `.jpg` (`js/jpeg.js`, no library), tangents, one material for the whole character. 512, 1024 or 2048 points wide. A recipe with neither material nor paint gives the same kind of file as before.
- **Painting over it**: `node tools/recipe.js my.json --maps` writes the pictures, `--skin my_base.png` takes yours. On the Model Stage: "Save its painting" and "Use mine instead".
- **Model Stage**: shows roughness, metal, shade and glow from pictures, for every model that has them. Metal mirrors sky and floor.
- **Stiff pieces are whole**: with `"skin": "hard"` the pieces on different bones each have a closed surface of their own. In one skin they folded at every joint. They are shaded by what moves along with them, so no black patch turns up when a joint turns.
- Faces that the simplification had left inside out are mended: none on the lamplighter and the moss hound, at most 0.006% of the surface on the others, from up to 0.034%.
- `"RightHand": "rest"` in a pose takes a hand, a foot or a bone back by itself. Words that nothing reads (`"colr"`, `"evry"`) are named, with the nearest one that is read.
- Two more examples, both written from the guide alone: a reef lizard and a tin watchman. The four others are painted. The pot of the cactus has earth in it, which its own clay had covered.

## 0.47.0

Characters from a recipe that a language model can write, and a look over anybody's clips.

- **Recipes**: a character as one short JSON text. It names bones, shapes and poses; the code does all exact work and says in plain words what is wrong and what to change. Out comes a `.glb` with skeleton, skin and named clips, which also
  stands, walks and runs, since its bones have the names the library knows. The whole format, made to be handed to a language model: [`docs/recipes.md`](docs/recipes.md). Four examples: `examples/recipes/`.
- `node tools/recipe.js my.json`: the model, pictures of it and of its clips, and the report. `--check any.glb` looks over the clips of a model from anywhere; `--bones` prints where the bones are.
- **Ready skeletons** for a person of any height and proportion and for creatures with two to ten legs, a tail, a neck and a jaw, with plain flesh on them if wanted (`"like": "skeleton"`); or bones all of one's own. The left side is written, the right one is made from it.
- **Skins** (`js/form.js`): rounded cones, eggs, boxes, rings and paths that melt into one closed skin within a limb, and never from one limb to another. A corner is carried by the bones of the nearest shapes and their neighbours in the skeleton only. Clothing is the same
  surface a little larger, so that nothing shows through when it bends. As many triangles as asked for, true edges where stiff pieces or colours meet, colours in the corners.
- **Clips** out of poses, keys and waves: loops that close by themselves, curves that never go past what is written, arms that hang, feet that stay where they stand while the hips move, hands that reach for a place or for another bone, gaits that do not slide, and elbows and knees that
  only close the right way.
- **`js/clipcheck.js`**: does a loop close, in place and in speed; do feet slide or sink; does the skin fold, is it wrung or squeezed; does a knee bend forwards; does anything flip from one key to the next. For every `.glb` with a skin and clips.
- **What hangs** (`js/trail.js`): chains of bones that no part of the body is (a scarf, hair, the ends of a sash) swing with every model that has them, live and in the clips that are written into it, and stay outside the body. Ears, hoods and the like come back to their shape; cloth falls.
- Bones named `foreL` and `fistL` are known for forearms and hands.
- **Model Stage**: "From a recipe" (paste one, drop one, or take an example; copy the instructions for a language model; copy the report back to it), "Clips in the file" for any model, "Look the clips over". A skeleton the library does not know is shown with its own clips now, where it was refused.
- `tools/look.js`: pictures of a `.glb` and its clips on one sheet with no graphics card.
- JavaScript only so far; the models it makes are plain glTF 2.0 (checked with the Khronos validator, opened in Blender) and go wherever such files go.

## 0.46.0

Work with a hammer, an axe, a pickaxe and a shovel; and swords that begin in the feet.

- **Four tools**, kits `hammer`, `axe`, `pickaxe` and `shovel`, for everybody who has hands: soldiers and people in plain clothes. `inp.work = {at, into, rate, deep, hold, to}`: he works there for as long as it is
  given; `true`: at something before him. It needs `js/tools.js`.
- **From the place that is hit, everything else follows**: how far he bends his back and his knees, how the handle lies as it lands, where his hands are. A nail on a low bench, one in a wall, a log on a block, a tree
  from the side and a hole in the ground are the same few lines with other numbers.
- **Each in its own way**: a hammer comes from the elbow, two blows a second or up to four, and the other hand holds what it hits; with an axe and a pickaxe the left hand stays at the end while the right one carries the head up and
  slides down; a tree is felled with one foot well ahead and the hips going round; a shovel goes in, is prised loose, comes up with the legs, and throws where he is told.
- `M.tools.from(ch, kit, {at, into}, heading)`: where to stand for it. `M.tools.spot`: what he would work on if he is not told. `inp.stance = 'shoulder'`: a tool is carried on the shoulder.
- The event `work` (`kind`: `swing`, `hit`, `dig`, `lift`, `throw`): where, which way, how fast (m/s), with what weight, and what is thrown with its speed and the time it takes.
- **How a swordsman stands**: each sword has its own feet: how far apart from front to back, how far to the side, how far each is turned out, how deep the knees, how high the heel behind. With a longsword the foot behind is turned well out and the hips are turned away; with a
  katana both point ahead, close together, the heel behind off the floor.
- **The whole body in a blow**: his weight goes back over the foot behind first; the hips and shoulders turn further; he sinks into the blow as it lands and leans over to the side it goes to; the foot that stays turns on its ball. A blow from the left
  takes the left foot with it (longsword, sword).
- **A katana's step**: the leading foot goes forward and the other one is drawn up behind it, not past it; he stays there for a moment, and goes back the same way.
- Because of that the blows reach further: a slash lands 1.39 m from him with a longsword (1.17 before), 1.34 with a sword (1.19), 1.14 with a katana (0.99), without the step. They land as soon as before, and what they are aimed at is met as before.
- **Model Stage**: the four tools, "At work", "On his shoulder", and what it is on: a bench or a wall, a log or a tree; the chips, the nail that goes in, two halves of a log, a hole and a heap. Films "The log is in the way", "It starts in the feet", "Two blows a second",
  "Hard ground", "One heap becomes two". **Gait Bench**: the tools for soldiers and people.
- Sound: a nail, a log, hard ground, a shovel going in and earth coming down (`nail`, `chop`, `pick`, `dig`, `earth`).
- New clip `work`; tools as meshes to the core's measures in `js/props.js`; rigs for everybody with each tool, and templates for the soldier and the person (`soldier_axe`, `person_shovel` ...).
- Mended: whoever was sent to another place in the middle of a step on the spot no longer leaps there; turning a thing over by exactly half a turn takes the short way over the top; the elbows of raised arms stay on one side.
- C: `clio_motion_tools.c` (**add it to your build**), `CM_KIT_HAMMER` to `CM_KIT_SHOVEL`, `cm_input.work` and its fields, `CM_STANCE_SHOULDER`, `cm_work_from`, `cm_work_spot`, the event `CM_EV_WORK` (`CM_NEV` is 45), 140 numbers for the inputs (`CM_NIN9`); through the
  flat interface `cm_body_work`, `cm_body_work_spot`, `cm_body_work_from`, `cm_body_worked`. **An array of things of your own (`cm_character.held`) now has `CM_PROPS` places, 17 where it was 13.** The same in Python, C#, Unity and Godot.
- 207 recorded runs, eight of them new. Recorded again: those with a sword; what the others do is as it was.

## 0.45.0

Two hands on the hilt, and out of the scabbard.

- **Longsword and katana**, kits `longsword` and `katana`: both hands on the hilt, each with its own guards, feet and blows. A longsword cuts from the
  right and the left with a step, its owner turned a little away; a katana stops with its point in front, its owner square to the other one, the right foot ahead. A katana's point goes at
  15 to 17 m/s, a longsword's at 13 to 14, and its blows take longer.
- **A blow from below**, `swing: {kind: 'rise'}`, for both. A kind a sword does not have is a slash.
- **How he holds it** between blows: `stance: 'middle' | 'high' | 'beside' | 'low'`. Without it he holds it before him, lets it sink when he has stood for a while, and takes it up beside his head
  when he runs.
- **Drawing and putting away** any of the three swords is done now, not faded over: the hand goes to the hilt, the blade slides along the scabbard and comes out, and goes back the same way. With a
  longsword and a katana the left hand holds the scabbard and draws it back. `armed` does it as before; it takes 0.85 to 1.15 s, and 1.1 to 1.9 s home.
- **The scabbard** is part of the pose (`pose.sheath`) and a joint of the rig (`Scabbard`), also for sword and shield, with the blade in it or not. It hangs there on a ladder, in the water and on the ground, too.
- **The cut out of the scabbard**: `swing: {kind: 'draw'}` together with `armed`, for a katana that is put away. It lands 0.97 s after it is asked for.
- **Warding off with both hands**: always with the blade, its point up or hanging down, whichever both hands reach better.
- The event `scabbard` (`way` 0 it begins to slide out, 1 the point is free, 2 the point goes in, 3 it is home), and two sounds for it, `slide` and `ring`.
- `M.reachOf(ch, kit)`: how far from him a slash lands. `M.BLADES`: every sword's own way, as numbers.
- **Fights** between any two of them (`Fence.create({kits: ['longsword', 'katana']})`): distance and habits follow the sword.
- **Model Stage**: "A longsword", "A katana", "From below", "Draw and cut", "In its scabbard", "He holds it", "The other one has"; films "Out of the scabbard", "Both hands", "Longsword, katana".
  **Gait Bench**: both swords, their stances, and key 4 for the blow from below; the sword fight takes the kit that is chosen.
- New clips: `rise`, `draw`, `drawcut`, `sheathe`; templates `soldier_longsword` and `soldier_katana`.
- Mended: whoever set off in the middle of a blow jumped forward by up to 19 cm in one step of time, and a foot in the middle of a step that was meant for standing leapt to its new place.
- C: `CM_KIT_LONGSWORD`, `CM_KIT_KATANA`, `CM_SWING_RISE`, `CM_SWING_DRAW`, `cm_input.stance`, `cm_pose.sheath`, `cm_reach_of`, the event `CM_EV_SCABBARD` (`CM_NEV` is 44), 121 numbers for the inputs
  (`CM_NIN8`); through the flat interface `cm_body_stance`, `cm_body_scabbard`, `cm_body_drawn`, `cm_body_reach_of`. **An array of things of your own (`cm_character.held`) now has `CM_PROPS` places, 13 where it was 11.**
  The same in Python, C#, Unity and Godot.
- 199 recorded runs, eight of them new. Recorded again: those with a sword, and those in which somebody sets off in the middle of a step on the spot; the others are as they were.

## 0.44.0

A blow goes where it is aimed, stops at what it meets, and can be warded off.

- **At a target**: `swing: {kind, target: [x, y, z]}`. The whole blow is tipped up or down and turned that way, and he steps as far as it takes. It passes within
  5 cm of the point from 1.35 to 1.8 m away. `track` moves the target until the cut begins.
- **What the blade meets stops it**: `near` takes rounded rods, and `M.shapes(ch, pose, who)` gives a body as such rods, its shield and sword with it. Steel and a shield throw
  the blade back, a body less so, `give: 1` lets it through. The event `met` tells what, where, which way, how fast and with how much push (N s). The next blow
  can follow a tenth of a second later.
- **Warding off**: `M.coming(S)` tells of a blow while it is still being wound up: where it will land, how the blade goes there, and in how many seconds (0.4 to 0.7).
  `parry` takes that as it is. What comes from his left, from above or straight on is met with the shield, what comes from his right with the blade, across its way and near the hilt,
  the point down where the blow goes low.
- **A blow taken on shield or sword** (`hit: {impulse, on: 'shield' | 'sword'}`) knocks that aside, and the body gets a third of it.
- **Two who fight with swords**: `js/fence.js`, game code on the core's inputs and events. They keep their distance, step in, strike once to three times, see a blow begin,
  and need a moment, as people do, before they ward it off or go back.
- **Model Stage**: "He strikes at" the air, a post, or an opponent. Films "At a post" and "A sword fight"; the camera gives two people room, also when one of them lies there.
- **Gait Bench**: "Start a sword fight", beside the fistfight.
- Sound: a blade on a shield, on a blade, on wood (`board`, `clang`, `stake`).
- In a blow the right foot steps and the left one waits for it. Hips no longer drop when a foot is sent elsewhere on its way.
- C: `cm_shapes`, `cm_coming`, the event `CM_EV_MET` (`CM_NEV` is 43), 120 numbers for the inputs (`CM_NIN7`); through the flat interface `cm_body_strike_at`,
  `cm_body_near`, `cm_body_near_body`, `cm_body_shapes`, `cm_body_met`, `cm_body_coming`, `cm_body_parry`, `cm_body_hit_on`. The same in Python, C#, Unity and Godot.
- 191 recorded runs, three of them new: at a post, two against one another, one who wards. Recorded again: the four in which somebody uses a sword; the other 184 are as they were.

## 0.43.0

The edge goes first, the whole body strikes, and every barrel flashes by itself.

- **Blows with a blade are made anew**: hand and blade turn together in one plane, so the edge always leads (within 4 degrees; before, it went across its
  way) and a thrust goes along a straight line. The point of the sword goes at 13 to 14.5 m/s where it was 37 to 50. A blow lands 0.55 to 0.7 s after it is asked for,
  not 0.23 to 0.28: a game that counted on that has to change, or give `pace: 2`.
- **They begin at the ground**: the back heel comes up, the hips turn, then the shoulders, then the arm, then the blade, and the front foot comes down as the
  point is at its fastest. He steps back again, or goes on from there (`go`). Whoever has struck keeps a stance for a while.
- **A fourth blow**, `backhand`, from the other side. **One after another**: the next can begin as soon as a cut is done, and what is moving is carried over.
- **A sword is as quick as it is easy to turn**: a longer or heavier one of your own takes longer for the same way.
- The shield makes room for the arm and comes back. The eyes stay on whom he fights.
- **Punches** begin at the hips, too, and the heel comes up.
- **Muzzles**: where the shots of a gun come out is found on a model by the hollows at its front, as many as there are, or set by hand
  (`bores`). Several take turns, or go off together (`salvo`). `M.muzzles` gives their places, the event `fire` says which one it was (`bore`), and flash and
  smoke come out of that one.
- **Model Stage**: buttons for the four blows, the shield, and going on forward; the gun seen from the front, with its muzzles marked: tap to add one or take
  it away, "One after another" or "All at once"; "Save the weapon" puts all that is set into the .glb. A fast blade leaves a trace. Films "Three cuts" and "A cut, slow".
- **Gait Bench**: pressed again, the sword comes back from the other side. The foot of the page no longer lies over the readings on a low screen.
- Sound: a blade is heard as it cuts the air (`swish`).
- New clip `backhand`; `attack`, `chop` and `thrust` last as long as the blows do now. C: `cm_body_blows`, `cm_body_thing_bores`, `cm_body_muzzles`, 102 numbers for the
  inputs (`CM_NIN6`). C# and Unity `Blows`, `Barrels`, `Muzzles`; Godot `blows`, `barrels`, `muzzles`; Python `blows`, `thing(..., bores=, salvo=)`, `muzzles`.
- 188 recorded runs, three of them new. Recorded again: the six in which somebody strikes or punches; the other 179 are as they were.

## 0.42.0

The butt stands in the shoulder, the eye behind the sights, and the pump is a pump.

- **Rifle and shotgun in the hollow of the shoulder**: the trunk turns side-on as far as the gun asks for (4 degrees with the rifle, 30 with the shotgun),
  the shoulder comes up to it, the other hand takes hold where it reaches (a gun has a nearest and a furthest place for it), the elbows
  follow. From the muzzle low to the target the gun turns about its butt. Before, the butt stood inside the chest of the stand-in and under
  the breast of a model.
- **He looks along it**: the head comes forward, down and over until the eye is in line with the sights, on a stand-in and on a model whose
  head and neck are measured (`nape`, `face`). The gun is there first, the head follows. One pistol comes up before the right eye. What he aims at he hits,
  to the side and uphill too: within 4 cm at ten metres, where it was up to 1.3 m.
- **The pump**: the wood moves, 10.5 cm back and home again in 0.4 s, by the hand on it, and the butt stays where it is. The empty case flies out
  when it is pulled, not when it fires. A new event `pump` (`way` 0 back, 1 home; `spent`), a new joint `ForeEnd` in the rigs of all who carry a shotgun.
- **Round by round**: a shotgun is loaded one shell at a time, one second each: down to the belt, up to the gate, in. One `loaded` for each. Firing breaks it
  off with as many as are in; into an empty gun he brings up the first with the pump.
- **A gun of your own** is read for this, too: the middle of its butt plate (`butt`), its line of sight over a scope or the top (`eye`), the nearest place for the other hand
  (`near`); `each` is how long one round takes. Stocks with a drop, trigger guards and magazines are read better.
- **Mended: springs at 30 steps a second.** A stiff one (a gun's kick, a claw's or a tail's strike) swung ever wider with so long a step, and guns flew out of
  the hands. It takes shorter steps by itself now.
- **Model Stage**: two films, "Takes aim" and "Round by round", and "Fires and loads" among what can happen in one. Cases leave the shotgun when it is pumped.
- C: `cm_body_thing_hold`, `cm_body_props` (what is in the hands, for games that draw their own guns), `cm_body_head`; events are 42 numbers now (`CM_NEV`).
  C# and Unity `Shoulder`, `Props`, `Head`; Godot `shoulder`, `props`, `head`; Python `thing(..., butt=, eye=, near=, each=)`, `props`, `head`.
- 185 recorded runs, three of them new. Everyone with a gun is recorded again. Of the others only what a stiff spring did in a long step has changed.

## 0.41.0

A shot goes through whoever fires it, people stand to a heavy gun, and one pistol is held in both hands.

- **Recoil through the whole body** (with `style.weight`): the push of a shot is the gun's mass times its kick, 6 N s for a rifle, 13 for a
  shotgun. The trunk is tipped back, the shoulder with the gun turned away, the hips go along, and the head stays behind for a moment. One rifle
  shot moves the chest 27 mm, a shotgun 61; before, next to nothing moved but the gun. The barrel and the eyes stay on the target.
- **Bursts** are leant against: he gives way first, leans in from the third or fourth shot, and comes forward when it stops. More than he can
  stand sends him back a step.
- **Stance**: whoever aims puts one foot ahead, bends his knees and leans in, as much as the gun asks for. With a chaingun the left foot is 32 cm
  ahead and the hips 4 cm lower than with a rifle.
- **One pistol in both hands** (kit `pistol`, twelfth in C and C#): before the middle of the body, arms out; the other hand meets it on its
  way up, fetches the magazine and lies round the first (hands: `support`). `pistols` is one in each, as before.
- A gun of your own that is heavier than ours of its kind kicks harder; `kick` and `rise` can be set.
- **Model Stage**: muzzle flash that lights the scene, smoke, cases that fall and bounce, back blast of the launcher; "Kick" from none to three
  times; "Flight" for creatures (hovers, slow, cruises, as fast as it can); a pistol or two; a film "A shot", four times slower. Effects are in films, too.
- The hand under a long gun stays closed when it works the pump, or takes hold nearer than the fore-end; on a chaingun it grips the bar
  over the barrels from above.
- C, Python, Unity, Godot, Blender and C# have it with the weight they already had. 182 recorded runs, six of them new; five with weight and guns are recorded
  again, all others are as they were.

## 0.40.0

What is carried has a weight and a momentum. People walk like a man, a woman, a trained man or a trained woman. A gun of your own
is read and held. And the small jerks are gone, most of them at their source and what is left by a motion filter.

- **Weight** (`style.weight`, 0 to 1): every thing has a mass and a balance (`M.PROPS`). Standing and walking, the body leans against
  it: with a rifle it stands upright instead of 3 degrees forward, with a chaingun and its belts (22 kg) it leans 5 degrees back
  and 4.6 to the side, a case of 6 kg pulls 3.8 to the side. Steps get shorter and longer on the ground, the arms stop swinging, the
  top speed falls (with the chaingun from 2.55 to 2.11 m/s). A pack on the back or armour on the body (`ch.burden`), one's own weight
  (`ch.mass`), and what a crate weighs (`pickup.mass`) count too.
- **Momentum**: a gun is swung, not pointed. 90 % of the way to a target at the side takes 0.25 s with pistols, 0.32 with a rifle,
  0.48 with a chaingun, and the heavy one swings past it. A light gun kicks harder than a heavy one.
- **Walks like** (`M.manner(S, 'trained man', much)`): sixteen numbers over the average person's: stride, hips, shoulders, chest,
  width of the step, toes, how far the elbows are out, fists. `'man'`, `'woman'`, `'trained man'`, `'trained woman'` or numbers of
  your own; `much` from 0 to 1.5. On Model Stage armoured models start as a trained man.
- **A gun of your own** (`js/thing.js`): a `.glb` without a skeleton. Its muzzle, its grip, where the other hand goes, what kind of
  thing it is and about what it weighs are read off its outline; length, weight and kind can be set. The hands go where its grips
  are, and it is seen in them. With nothing to aim at the muzzle points down (`input.low`).
- **Smoother, at the source**: a foot that stops, lands or leaves the ground, the toes, the heel, the knee at full stretch, a foot
  on its way round the other and over a stair's edge no longer change from one step to the next (toes 159 to under 10 radians a second
  per step, a stopping foot 47 to 3 m/s). An arm that is all but straight does not turn over. A planted foot its leg cannot quite
  reach lifts its heel; its ball stays where it stands. The pages step the same share of time in every picture: on a model of
  another size every fifth or sixth picture used to be a step ahead.
- **A motion filter** for the rest (`js/ease.js`, `style.ease`, 0 to 1): where a part breaks into another movement than it was in, the
  break is taken out and put back over the next tenth of a second or so. An offset that wears off and no low-pass, so nothing comes
  late; planted feet, hands that hold something and blows are left alone. `S.pose` is the smooth one, `S.raw` the other.
- **C, Python and the engines** have all of it: `cm_body_weight`, `_manner`, `_ease`, `_low`, `_parcel`, `_thing`; `WalkLike`, `Weight`,
  `Ease`, `Hold` in C# and as fields of the Unity component; `manner`, `weight`, `ease`, `hold` in Godot; `manner=`, `things=` in
  Blender. All runs are recorded again, eleven new ones with weights, manners, guns and easing among them; every language
  gives the same to nine digits.
- **Sound**: shots, made by Ballistic Foley Lab from the bullet and its speed; a shotgun that is worked; reloading.
- Three more films ready to be made on Model Stage: "Two walks", "A weight", "Aims and fires". Launcher, shotgun and chaingun can be
  chosen there.
- Mended: a person's planted foot no longer comes off the shin by up to 1.2 cm where the ground falls away faster than the hips follow.
- Not yet: one pistol held with both hands (there are always two); a sling; a gun's reading knows five kinds and no blades.

## 0.39.0

People trip over what lies about and slip on what is wet; armour counts, in the hands and on the ground; and falls, getting up
and wings have left JavaScript: they are in C now, and through it in Unity, Godot, Blender, C# and Python.

- **Tripping and slipping** (`js/stumble.js`): `env.things` are boxes that lie about, `env.friction` says what the floor holds.
  What a person sees he steps over, or on to if it is deep. What he does not see catches his foot: early in the step the foot
  is lifted over it and comes down further on, late in the step it is put down before it at once; a few quick steps, the arms
  thrown out, or he goes down over it. Backwards over a crate he lands on his back. Where a step asks more of the floor than it holds
  the foot slides, a little and nobody sees it, or he throws his arms up, or he falls. `Stumble.mind(S, { heed, steady, up })`
  says how often he looks, how well he catches himself, and whether he gets up. On Model Stage: "Things", "Ice and water", "Both".
- **Thick bodies.** A model's own chest, hips, forearms and shoulders are measured from its surface, and what it holds is held in
  front of them (`ch.bulk`): a rifle's butt against the breastplate, the gun turned as far as the left hand needs, the body
  turned back by as much when he aims. Rifle, shotgun, pistols, sword and shield no longer go through armour.
- **What he lies on is his own surface** (`ch.hull`): up to a few hundred points of the model that stand out, each carried by its part.
  On two armoured models the armour lay 14 and 27 cm deep in the ground; now it is within half a centimetre on average, 1 cm at
  the deepest. While he falls it is up to 5 cm for a moment, while he gets up up to 8, at fingers and toes. The body also
  bends between hips and chest, as lying bodies do, and what is slung on the back gives way to the ground.
- **C**: `clio_motion_falls.c` (knocked down, up again, picking up what was dropped, tripping, slipping) and
  `clio_motion_wings.c` (wings of skin or feathers with their corners, and a person in the air on them). They need room of their
  own beside the body, so a body that never falls is as small as before. 19 recorded falls and flights (`spec/falls`, 918
  poses, `tools/falls.js`) come out the same to nine digits. For that, places and speeds of a falling body are rounded to a ten-thousandth of a
  millimetre in every language: a fall makes much of little.
- **For engines** (the plain-number interface): `cm_body_call` 20 to 24 to knock, get up, wear, take off and land;
  `cm_body_things`, `_floor`, `_minds`, `_hull`, `_bulk`, `_happened` (what met the ground, where and how hard, for sound and dust)
  and `_wing` (corners and normals). In **C#**, in the **Unity** component (box colliders to trip over, wings as meshes, `Knock`,
  `TakeOff`), in **Godot** (`knock`, `add_thing`, `wear`, `wing` for an `ArrayMesh`), in **Python** through the library
  (`native.Body`), and in **Blender** (`live.Fast`: keyed bones, and wings as shape keys that play with nothing installed).
- Blender runs two new scenes, falls and flight: all measurements pass in Blender 5.3.1. Unity's run on the stand-in; the Godot
  extension compiles; neither engine has been run.
- Two more films ready to be made on Model Stage: "He never looks down" and "Mind the ice".
- Not yet: the plain Python version (without the library) has no falls and no wings for people; the largest guns still brush
  the thickest armour (a launcher 8 to 11 cm); he knows boxes and the ground, not walls or other people.

## 0.38.0

Down is no longer the end of it: people get up again. And wings for those who have none.

- **Getting up again** (`js/rise.js`): `Rise.up(S, ch, env)` once he lies there, or in one go with the push,
  `Fall.knock(S, ch, env, { push, up: 1.5 })`. From his back he sits up on one arm and comes forward over his feet; from his
  front he goes by hands and knees and one foot set forward; from his side whichever is nearer, or as he is told. Where hands,
  knees and feet take hold follows from how he lies and how long his limbs are. What he leans on stays where it is, no bone
  stretches, nothing goes through the ground; hills and stairs too. About three seconds, or longer when `pace` says he is
  hurt. The end of it goes over into the core's own standing, so he walks on without a stop. Pushed over halfway, he
  falls again.
- **What he dropped he picks up again**, one thing after another, each with the hand it belongs in; `fetch: false` leaves
  it on the ground.
- **Wings for a body that has none** (`js/winged.js`), of skin or of feathers, worked out from a kind and a span. Folded on
  the back they follow the body a little late. To take off he crouches, they open, and the first beat lifts him; in the air
  he lies the flatter the faster he goes; to land he rears up, beats against the air and walks on. For any person's model on
  Model Stage, and in place of the plain wings for the dragon of Gait Bench, where the plain ones stay as an option.
- **A bat** (`js/bat.js`), made from nothing: body, ears, skin and 41 bones in a .glb of half a megabyte. On Model Stage as
  "Our bat"; other programs open it as a file.
- **Sound**: hands, knees and feet that are put down and not dropped, clothes that shift, the breath it costs; feathers, a
  brighter rush than skin, and the dry slide of them as a wing opens or closes; both feet as they land.
- A body that comes to rest on hands and knees after a fall now sinks down, where it used to stay for nine seconds; a
  dropped shield lies flat.
- Two more films ready to be made on Model Stage: "Up again" and "On wings".
- JavaScript only, all of it. The recorded runs, C and Python are as they were.

## 0.37.0

A walk that keeps no clock's time, a body that a force knocks down, things in the hands, and wings with joints.

- **Rhythm.** Until now creatures and machines stepped like clocks: one stride differed from the next by half a per cent.
  With `life`, every body's pace now drifts slowly, each step comes a little sooner or later than its turn, one leg by
  habit always so, and is set down a little beside its place. Strides now differ by 2 to 4 % in people and animals and by
  about 1 % in machines, and a slow stride is followed by a slow one more often than chance has it, as in people who are
  measured. `ch.loose` says how loosely a body keeps time. Without `life` every stride is still the same. In JavaScript, C
  and Python alike.
- **Life for machines.** A walker's body gives a little under each foot, leans to where a foot is missing, dips when it
  brakes and rocks once before it stands; its head is held level, late and a little too much; it looks about in quick
  turns with rests between them. Animals have a softer share of the same.
- **Knocked down by a force** (`js/fall.js`): `Fall.knock(S, ch, env, { push: [260, 0, 0], at: 'chest' })`, in newton-seconds.
  A light push he sways with, a harder one costs him steps, past that he goes down: worked out in three dimensions with
  sixteen masses, joints that bend only as far as joints do, and muscles that try to save him - a step, arms out, knees
  bent, chin in - and then let go. Or knocked out at once. What he held falls on its own. On Model Stage: how hard, from
  where, and where it lands. JavaScript only; the older `die` stays as it is everywhere.
- **Things in the hands are things** (`js/props.js`): a rifle, pistols, a sword and shield, a case, a case on wheels, a
  shotgun, a launcher, a chaingun and a flamethrower as meshes to the core's own measures, on Model Stage and in its videos.
- **Wings with joints** (`js/wings.js`), for models from CLIo Rig 0.2: stretched and brought forward on the way down, drawn in
  at the elbow and wrist on the way up, the hand later than the arm, the fingers bent by the load. How fast they beat
  follows from weight and span, how far from the speed. It hangs in the air, flies, glides when it can, leans into turns;
  arms and feelers trail and swing. The older, simpler wing stays for the dragon and the wasp.
- **Sound.** Every leg has a voice of its own, higher or lower, stronger or weaker, heel and toe closer together or further
  apart. Shoes: bare feet, soft soles, hard heels, boots, armour. A sleeve that brushes the body, a sling that clicks, wheels
  that roll, a runner's breath, a machine that settles on its joints, and the air that a limb stirs up, silent in a walk and
  heard in a run. A body that goes down is heard part by part, each as loud as it is heavy and fast. Wingbeats. Further off
  there is less of the sound and more of the place, and what is behind the body is a little covered by it.
- **Stairs.** A person who has slowed down on the way chooses his tread again. Running up from anywhere, half as many feet
  end up in a riser as before.
- 165 recorded runs (7,908 poses), four of them of living animals, machines and a runner on stairs.

## 0.36.0

The sound of a movement, live on Model Stage and in its videos.

- **Every sound has a cause in the motion** (`js/foley.js`): a foot that lands or lifts, a breath in step with the stride, a
  jump, a blow, a fall, a thing taken or put down. Nothing sounds by itself. What it sounds like comes from where it
  happens: what the body is made of (person, beast, insect, soft and wet, light or heavy machine), what it treads on (ten
  floors; left alone, it goes with the ground: stairs are wood, hills are grass), where that is (room, hall, street,
  forest, cave, open field) and what it weighs.
- **Sounds for bodies that are not people**: claw tips tapping, shell plates slipping over each other as a leg swings, hide,
  wet skin with its bubbles, breath through a throat as long as the body is large, hydraulics and gear motors that work
  only while a leg moves.
- **The step comes first.** All else is set so many decibels below it, measured on each sound as it is made. The mix is
  turned up or down as a whole and never squeezed.
- **Model Stage**: a Sound part with all of this to choose while the figure moves. "Make a video" puts the sound into the
  .mp4 (AAC where the browser has it, as Chrome and Edge do on Windows and macOS; Opus elsewhere) and offers it as a .wav
  with a mark at every step.
- **A sound log** with each video: every sound, when it comes and how it was made, enough to make it again. The .mp4 and
  the .wav say in their own metadata what made them.
- `tools/foley.js`: the same sound, sample for sample, from a film's cue sheet on the command line.
- Steps on floors are made by the engine of [Ballistic Foley Lab](https://github.com/eigensoundlab/ballistic), carried
  unchanged in `vendor/ballistic`. No recordings are used.

## 0.35.0

People on stairs, fingers for hands that have none, and creatures and machines with any number of legs.

- **Stairs.** A person now sees the treads: each foot goes down whole on one, one tread a step, two when running up.
  Going down, the front of the foot lands first, the weight comes down after it and is caught in the knee, and the pull
  of the way down makes the body faster than it meant to go: it carries that on for a few steps where the stairs end.
  In JavaScript, C and Python (`style.stairs`, 1 if left out; 0: treads are ground like any other). The flat interface,
  C#, Unity and Python's `native` can lay a flight of steps (`cm_body_ground_steps`). `js/test/stairs_test.js`.
- **Hands without finger bones get them** (`js/fingers.js`). Rigs from services such as Meshy end at the wrist, so nothing
  could be held. The fingers are found on the hand's own surface, given bones, and close around a grip, a case, an apple.
  Model Stage and `gaitbake --fit` do it by themselves; `node tools/fingers.js my.glb` writes a file with the bones for use
  elsewhere. Tried on the library's own figure with its fingers taken out: the joints come back 5.5 mm from where they
  were on average, in a hand of 190 mm.
- **Creatures and machines on skeletons of their own** (`js/creature.js`): two legs or more a side, or one in the middle; a
  spine that turns with the steps, tails and tongues as chains, a head that looks about, a jaw, pincers, a gun, a loose
  shell. How long its steps are, how fast it can go and which leg follows which come from the lengths and the places of
  its own legs. Thick legs that stand close together do not go through each other: the walk is laid out so that they are
  clear all the way up, not only at the feet. The skeletons come from [CLIo Rig](https://github.com/eryxgames/clio-rig), a new helper that gives a
  shape without bones its skeleton and makes heavy models light. Drop one on Model Stage: it walks, and can be filmed.
  In JavaScript only, for now; clips written into the file play anywhere.
- **Four-legged bodies in tight turns**: a foot held back because another stood in its way was let go all at once when
  that one lifted, sometimes as it landed (a jump of 17 cm). It is let go by degrees now, in all three languages.
- **Model Stage**: normal maps were lit upside down along one direction; models made with them now look as they were
  meant to.
- **A field was added at the end of `cm_style`** in C, and several inside `cm_state`: code built against 0.34 has to be
  compiled again. Start a style from `CM_STYLE`.

## 0.34.0

People walk on straight legs, and Model Stage makes videos.

- **The leg of a walker** follows the joint angles measured in gait laboratories through the whole stride: 6° away from
  them on average at the knee, where it was 21° before. People land on a nearly straight leg, no longer creep on bent
  knees or lift the foot high before it lands, and the knee no longer jolts as the foot leaves the ground. Unarmed people
  stand at ease on nearly straight legs. Runners leave the ground without the jolt. **All clips of people have changed**;
  other bodies move as before. The same in C and Python (157 recorded runs, 0 wrong). What was measured is in
  [`notes/life-and-models.md`](notes/life-and-models.md), and `js/test/human_test.js` keeps it.
- **Videos from Model Stage**: "Make a video" frames the stage as a post (4:5), a story or reel (9:16) or wide (16:9) and
  records an `.mp4` in the browser, 1080 pixels, 30 pictures a second. Five are ready-made: life off and on side by side,
  the model over the rules that move it, five people, a hand that takes an apple, a run four times slower. Headline,
  camera, background and length can be changed.
- **They repeat without a jump** although no two steps are alike: the page looks for the stretch of movement that ends
  most like it began and turns its end into its beginning, bone by bone (`bench/take.js`).
- The eigensound lab name can stand on the page and in the videos, with Model Stage smaller under it, or be left out.
- Five or more of our own figure on the stage wear different clothes.
- What is taken from in front of a person lies on a post, and goes back there.

## 0.33.0

People who walk and run as people do, and models from elsewhere moved on their own skeletons.

- **People.** The soldier and everyone in plain clothes have a person's stride, foot path, hips, shoulders, arms and
  head, checked against published measurements of walkers and runners (`js/test/human_test.js`). Feet on the ground keep
  their direction while the body turns over them. **All clips of people have changed**; other bodies move as before.
- **Life.** `style.life` (0 to 1, 0 if left out): one step differs from the next, the eyes and the head go to things and
  look into turns, the weight shifts from leg to leg when standing. `setSeed(S, n)` gives a person ways of their own:
  the length of the step, how the arms are carried, how upright, how curious. `inp.look`: a point to look at without
  aiming at it. The pose has `look` (where the eyes go) and `hside` (the head's own right-hand side). The clip recorder
  takes a `seed`; clips still loop.
- **The same in C and Python** (157 recorded runs, 0 wrong), in the flat interface (`cm_body_life`, `cm_body_look`), C#,
  Unity (alive by default, every object somebody else) and Godot (`life`, `look_at`; not yet run there).
- **Models from elsewhere.** `js/model.js` and `python/clio_motion/model.py`: a person made and rigged in Meshy, Mixamo,
  VRoid, Unreal or Blender is measured, a character is made with its lengths, and its bones are posed live: all spine
  bones, collar bones, wrists, fingers, neck, eyes. Feet do not slide, wide bodies keep their arms clear.
- **Hands** (`js/hands.js`, `clio_motion/hands.py`), for models with fingers: at ease as measured on people, restless when
  there is nothing to do, half closed in a run, fists on guard, open before taking a thing, and a grip for each kind of
  thing that is held, with the forearm turned and the wrist placed to suit. The options were looked into first (notes).
- **Model Stage** (`docs/stage.html`): drop a `.glb` on it and it walks. The simple shapes stay as the alternative.
- **Clips into any model**: `node tools/gaitbake.js person --fit any.glb`.
- **Blender**: `clio_motion_live.Person(armature)` and a button, Move This Person, for any humanoid armature
  (`tools/blender/test_people.py`: five models over hills, in Blender 5.3.1).
- **A detailed person** made from nothing, `js/figure.js` (`gaitbake --figure`), with fingers and eyes: free to use.
- `js/glb.js` reads and writes `.glb` files with no other library.
- [`notes/life-and-models.md`](notes/life-and-models.md): what was measured and read before this was built.

## 0.32.0

The library in 3D engines: Blender (run and measured), Unity and Godot (written, not yet run in the engines).

- **The skeleton from the library alone.** The flat interface now gives what an engine needs with no rig file:
  `cm_body_joint_name`, `cm_body_joint_parent`, `cm_body_rest` (the template pose) and `cm_body_capsules` (the
  stand-in model's solid parts: joint, two ends, radius, colour - a model to look at, or collision shapes for
  cloth). Python: `native.Body.joint_names()`, `.joint_parents()`, `.rest()`, `.capsules()`. Nothing else in the
  library has changed; the recorded runs are the same.
- **Blender, live.** `tools/blender/clio_motion_live.py`: the library steps a body and an armature built on
  `templates/3d` follows it frame by frame, with the ground taken from any mesh and the target from any object;
  the bones can be keyed, the model made a collision body for cloth.
- **Blender, test scenes.** `tools/blender/test_scenes.py` builds four scenes (every character; aiming all the
  way round; a mesh of hills as the ground; a cape as Blender's cloth), measures in Blender what came of them,
  and saves them as `.blend` files that play with nothing installed. Run with Blender 5.3.1: all pass.
- **C#.** `engines/csharp/ClioMotion.cs`: the C library behind one class, in one file, for Unity or any .NET
  program. Its test plays every recorded run through it: 149 runs, 0 wrong.
- **Unity** (6 or later). `engines/unity`: a package with a component that drives bones from the library - a
  stand-in built from the library, or a model built on the rig - capsule colliders for the solid parts, the
  ground from a terrain, and the four test scenes in the editor's menu. Its arithmetic is run in CI against a
  stand-in for Unity's own (`engines/unity/Standin~`): all four scenes pass. **Not run in Unity.**
- **Godot** (4.3 or later). `engines/godot`: a GDExtension, `ClioMotionBody`, with the library compiled in, for
  GDScript and C#; a project whose main scene is the four test scenes. The extension compiles and links against
  Godot's interface. **Not run in Godot.**
- **Demo shots.** `tools/blender/demo.py` builds four short shots with a moving camera (a chase over hills,
  soldiers tracking a dragon, a runner in a cape, a parade of every kind of body) and renders them to frames
  and `.mp4`; upright by default.
- `engines/godot/run_tests.ps1` runs the Godot scenes on Windows given the path of a Godot program. The C tests
  say why they fail when they are run away from the repository (they read `../spec`).
- `tools/aim3d.js`: how well a weapon points at a target all round the body.
- `tools/blender/test_addon.py` bakes each kit's rig with its kit (six rigs added since 0.30 failed there); it
  passes with Blender 5.3.1.
- [`engines/README.md`](engines/README.md): the ways into an engine, what is tested where, what the scenes
  found, and what the library could offer cloth and physics.

## 0.31.0

Limbs that keep clear of one another; water; bodies with no legs; many bodies at once.

- **No limb through another.** The octopus and the scorpion passed legs through legs, and a check of
  every body in three dimensions found the same, less plainly, in most of them. Now every legged
  body is walked, run, turned both ways, side-stepped, backed, stopped and started, spun on the
  spot and taken over rough ground, and at every pose the rig's own solid parts are tested pair by
  pair (`js/test/cross_test.js`): no limb passes through another in any of it. The scorpion, the
  spider, the mantis, the wasp and the mech touch nowhere; the octopus by 8 mm at most. What made
  the difference:
  - a body with three or more legs on a side takes steps no longer than the room between a foot
    and its neighbour, and goes faster by stepping more often (the scorpion's top speed is now
    2.4 m/s, the octopus's crawl 1.0); it turns on the spot no faster than all its feet can be
    brought round;
  - side steps are as short as the room between the feet and the reach of the leg, with the feet
    set wider; a tight turn is taken in short quick steps;
  - a foot is not put down inside another foot's clearance, keeps to its own side on its way
    through a turn, and goes round a planted foot of the other side;
  - an animal with fore and hind legs puts its hind feet down outside its fore feet once the
    steps are long enough to overlap, as a trotting or galloping animal does;
  - a hanging hand, and a case carried in it, stays outside the hip however the body leans; the
    heavy builds stand a little wider;
  - a tail does not pass through a hind leg nor swing forward through the body; the horse's tail
    hangs from the back of the rump, not inside it;
  - the scorpion's claws leave the front of its shell, clear of the first legs; the octopus's
    mantle is carried behind the head, rides on the arms, and its last arms go out beside it.
  What still touches is printed by the test: thigh against the other leg's shin in a tight turn
  (up to 44 mm on the heavy builds), a galloping horse's hind thigh against its fore shin (57 mm),
  a raptor's knee against its chest, a lab coat against the legs under it.
  Each body's leg thickness is in its character (`thick`); `clear` overrides how near two feet
  may come.
- **Water.** `env.water(x, z)` gives the height of the surface (C: `cm_set_water`; Python:
  `step(..., water=f)`). Wading costs speed, most of it by the chest, takes the bounce out of
  the step and the height out of a jump, and free hands are carried above the water. A body that
  swims (`swim: { v, density }`: the soldier, the people, the gunners) comes off its feet where
  the water reaches the collarbone: it is held up by the share of it under water over its
  density, adds what it must to keep its head out, treads water upright when still, crawls along
  the surface when moving, goes under with `dive` (metres), and stands again where the bottom
  rises. A plunge from a bank takes it under by its own speed (`splash`). Knocked down in the
  water it does not fall as through air: a lighter body floats up, a heavier one sinks slowly.
  A body that does not swim walks on the bottom.
- **A fish, a shark and an eel**: one body plan. A wave of bending runs down the body and grows
  towards the tail (in the eel the whole length takes part); one beat covers a fixed share of the
  body's length, so a faster fish beats faster, not wider. It holds its depth, turns by bending,
  darts (`dart`), bites, lies on its side where the water is too shallow, and floats belly up
  when dead. With no water given it is in water everywhere.
- **A snake and a worm**, which lie along the path their head has taken. The snake's bends stay
  where they are on the ground and the body slides through them, its links keeping their length;
  it carries its head up when it stops, flicks its tongue, and strikes (`bite`). The worm goes by
  a wave of shortening that runs back along it: its short, thick links stand still on the ground,
  the long thin ones move, and a link keeps its volume.
- **A blob**: fourteen points drawn back to their places in its own shape, which is turned as it
  rolls and may be squashed or stretched as a whole, its volume kept (shape matching). It sags
  under its weight, rolls on its skin, hops (`jump`), flattens when it lands and wobbles after.
  The same at 30, 60 and 120 steps a second.
- **Many at once**, in the bench: 25, 100 or 400 more of the body on stage, either each stepped
  whole or all drawn from one stride kept as plain numbers at 24 moments, each at the place in
  the stride that the ground it has covered gives. The panel times the stepping, the making of
  drawable parts and the drawing.
- Clips for the bodies with no legs: idle, walk, run, attack, turn, die (a blob also jump; a worm
  has one pace and no bite).
- Events `splash` (`pos`, `v`, `depth`) and `dart`. C: `CM_NEV` is 29; `cm_body_water`,
  `cm_body_dive`, `cm_body_dart`; `cm_input_from_numbers_n` reads 94 numbers (`CM_NIN3`: dive,
  dart). `cm_body_step` still reads 82 and `cm_body_events` still writes 22 counts, so a program
  built against 0.29 or 0.30 runs unchanged. Python: `native.Body.water`, `.dive`, `.dart`.
- The recorded runs were all recorded again (the gaits changed): 149 whole-body runs, 6,828
  poses, 2,276 skeletons, 732 clips. A game that keeps clips baked with an earlier version keeps
  them; baked again they differ slightly, and the scorpion and octopus plainly.
- `CITATION.cff`: how to cite the library (DOI for all versions: 10.5281/zenodo.25193046).

Not done: four-legged animals do not paddle (they wade on the bottom); the fish are drawn
roughly; a worm's thickening is in the pose (`radii`) but a rigid bone cannot carry it, so a
model has to scale its bones or let its skin stretch between them.

## 0.30.1

- The bench's "Wall ahead" is a block with a far end, and it stays in the ground. Before, the wall was taken away
  from under the body a few steps after the climb - which since 0.30 is a fall, onto ground that showed no edge.
  Now the top is walked along and its far edge stepped (or fallen) off like any other.

## 0.30.0

Things taken by hand from wherever they are; edges, drops and faces; and a course to run.

- `take = { at, item, hand }` takes something small with one hand from a point of the world, and
  `place = { at }` puts it down. What the body does about it follows from where the point is and
  how far the arm goes, not from a name: the floor is a squat, a table a lean, a shelf a stretch
  up on the toes, a branch out of reach a hop no higher than it has to be, with the hand closing
  in the air. Lower than the shoulder, the back bends or the knees do, whichever costs less
  (a bent back is the cheaper, and either costs more the further it goes), and the hips go back
  as the shoulders go forward. Out of reach, the hand goes out and comes back empty. `take` and
  `place` events when the hand got there; the thing is in `pose.item` while it is held, carried
  in front of the hip while the other arm swings, and dropped (`drop`) when the body is knocked
  down. Items: `mushroom`, `teacup`, `book`, `apple`.
- The ground can end. Walked, run or pushed off an edge deeper than half a leg, a body that can
  jump falls (`fall`) on the arc its speed gives; a foot that finds nothing to step on goes out
  over the drop first. It lands with an `impact` event that carries the speed, the height fallen
  and how hard that was (0 up to a jump and a half; 1 from three body lengths): a hard landing is
  taken deep, the body folds forward, free hands go out to the ground, and the feet dig in until
  it is over. What it costs beyond that - a roll, damage, a knock-down - is the game's to say.
- A face higher than half a leg stops the body, on the ground and in the air, with a `bump`
  event that says where the top edge is: `grabLedge` with that point catches it. A foot is not
  put on top of what is too high to step onto in one: it comes down this side of the rise, so
  stairs are run up a step at a time or two, and a wall is not walked through.
- Jumps are the height they should be at any step length. The arc is integrated exactly and the
  take-off speed is the one that belongs to standing height: a soldier's jump is 0.414 m at 30,
  60, 120 and 240 steps a second (0.29: 0.28, 0.44, 0.43, 0.43), and the hips keep to the
  parabola to the last digit. `jump` takes a number too: 0.3 to 1, that part of the full height.
- Three jolts found by measuring and taken out: the hips no longer drop the moment a foot touches
  (what the leg will want is let in over the second half of its swing: at a run 22 g becomes 8 g,
  on a step down 60 g becomes 3 g, as second differences at 120 Hz); the step in which a jump
  lands is no longer taken twice (40 g becomes less than 16 g). Every recorded run moved by
  this, so every clip and template was made again.
- The bench has a course ("Course", beside Flat, Rough and Steps): a lap of a game's level sized
  by the body's own leg - a mushroom, a cup on a table, a book on a shelf, an apple on a branch,
  steps, a gap, a drop, a wall to catch the edge of, a long drop, stairs. A runner does it alone
  or it is played by hand (E takes and puts down); a panel reads off, from the poses as drawn,
  how far the hips are off the arc in the air, the jolt at the hips, how far planted feet moved,
  how hard the last landing was, and how the last thing was reached.
- C: `cm_body_take`, `cm_body_put`, `cm_body_item`, `cm_body_events_n`; `cm_input` has `take`,
  `place` and a `jump` that is a number; `cm_event` carries `speed`, `drop`, `hard`, `over`.
  `cm_body_step` still reads 82 numbers and `cm_body_events` still writes 22, so a program built
  for 0.29 is not read or written past its arrays. Python: `take`, `place` in the inputs;
  `native.Body.take`, `.put`, `.item`.
- 132 recorded runs (17 new: the four things by four bodies, misses, 30 steps a second, drops for
  two legs, four legs and a mech, a face in the air, a step too high, a caught edge), 39 ground
  replays; C and Python agree with the reference to 7e-10.
- `notes/motion-study.md`: what is measured and what was found, the data a comparison could use,
  the relations from biomechanics the rules lean on, how many bodies a core steps, and what a
  worm and a blob would be made of.

## 0.29.0

Troopers: a shotgun, a rocket launcher, a flamethrower - each with moves of its own.

- `shotgun` (prop `shotgun`): shouldered as a rifle is; a shot every 0.7 s, and between shots the
  left hand works the fore-end a tenth of a metre back and forward again; eight shells, then it
  is loaded as a rifle is. It kicks twice as hard as a rifle.
- `rpg` (prop `launcher`): a tube on the right shoulder with a rocket in its mouth. The trigger
  held, it is steadied for 0.45 s (its `spin`) and fires; it is loaded again at once (`auto`):
  the left hand goes down to the hip empty and comes up with the next rocket to the tube's
  mouth, 2.8 s in all. Fired and not yet loaded, there is no rocket in it (the rocket is the
  prop's "magazine", drawn back inside the tube: `back`). Carried at a jog at most.
- `flamer` (prop `flamer`): a lance at the hip, both hands on it, and two tanks on the back in
  place of the pack (the rig's). A stream of 13 puffs a second - `fire` events - for as long as
  the trigger is held (`stream`); 120 of them to a canister; walked with.
- Any of the three bodies that bear arms carries any of the eight weapons. 50 rigs now.
- Clips: `attack` holds the trigger for a second for the launcher and the flamethrower.
- C: `CM_KIT_SHOTGUN`, `CM_KIT_RPG`, `CM_KIT_FLAMER`, `CM_PROP_SHOTGUN`, `CM_PROP_LAUNCHER`,
  `CM_PROP_FLAMER`; the flat interface takes the kits as 9, 10 and 11.
- Gait Bench: the three weapons under "In the hands".
- Checked: 7 more recorded runs (115; 4,974 poses; 1,658 skeletons; 697 clips), which C and
  Python reproduce; everything recorded before is unchanged. `js/test/trooper_test.js`.

## 0.28.0

Gunners, and weapons that change hands.

- Two weapons: `chaingun` (prop `chaingun`: fired from the hip, the right hand on the grip
  behind and the left on the handle on top, ammunition in a box under it, 200 rounds) and
  `chainguns` (two of prop `sidegun`, one in each hand, fired in turn, 150 rounds each). The
  barrels take 0.35 s to come up to speed once the trigger is pulled, every time it is pulled
  (`spin`); then 20 rounds a second, or 24 from the pair. A round pushes the body back a
  fifth as hard as a rifle's (`bodyKick`, now also a kit's). Carried in the hands it is taken
  at a jog at most, a pair at a walk (`pace`). A new belt takes 3.2 s; the muzzle goes down
  while it is fed in.
- Two characters who come with the chaingun: `gunner` (heavy armour, shoulder pads, a drum on
  the back) and `commando` (bare arms, a headband, a belt of rounds across the chest). They are
  the soldier's skeleton, built a fifth thicker by the rig (`HEAVY`).
- Any body that bears arms carries any weapon: `kitFits` no longer ties a kit to one character,
  only people who are not soldiers to their own things. A soldier takes the chainguns, a
  commando the sword. `kitsOf(ch)` (`kits_of` in Python) lists what a character can carry.
  41 rigs now; as files, clips and templates are kept for every weapon with the soldier and for
  the other two bodies with the one they come with (`kitsKept`) - any other is recorded or
  made when asked for.
- Clips: a chaingun's `attack` is a second long, the trigger held through the barrels' coming up.
- C: `CM_KIT_CHAINGUN`, `CM_KIT_CHAINGUNS`, `CM_PROP_CHAINGUN`, `CM_PROP_SIDEGUN`; the flat
  interface takes the kits as 7 and 8. An older library passes over a kit it does not know and
  the body keeps what it had: `native.has_kit(kit)` says whether the one loaded knows it.
- Gait Bench: the gunner and the commando, and every weapon under "In the hands" for all three.
- Checked: 6 more recorded runs (108; 4,518 poses; 1,506 skeletons; 625 clips), which C and
  Python reproduce; everything recorded before is unchanged. `js/test/gunner_test.js`;
  `python/tests/test_mesh.py` now also checks that a pose's joints are its rig's by name, for
  every character with every kit it can carry.

## 0.27.0

A woman, a wardrobe, and anyone at all.

- `woman`: a fifth person who is not a soldier - the same skeleton (so the same clips, kits and
  templates' joints), a body narrower at the waist and shoulders and wider at the hips, long
  hair, and hips that sway a little more.
- A wardrobe for the five people (`js/rig.js`: `OPTIONS`, `WEAR`, `wearOf`): `shape` (m, f),
  `hair` (none, short, long, bun, tail), `hat` (hard, cap), `hood`, `coat` (lab, long), `skirt`
  (short, knee, long - a dress is a skirt the colour of the top), `sleeves` and `legs` (long,
  short; legs also bare), `band`, `tank`, `pack`, `boots`, `box` (brief, tool). `buildPrims`
  takes `wear` (over the character's own), `colors` by name (skin, hair, top, suit, skirt,
  shoe, glove, hat, band, pack, box, trim) and `build` (how thick the body's parts are). What a
  character wears as it comes is as it was: the four earlier people, their rigs, skeletons and
  templates are unchanged to the byte.
- Gait Bench: "Who it is" - ready-made people (a man, a woman, a woman in red, a tourist, a
  worker, a doctor), "Anyone" for one made up, every option and colour, build and height, and
  the line for CLIo's `models.json` to copy. A height shows as it is in an engine: the same body
  seen smaller, against a tape in real metres.
- For other languages: `spec/wardrobe.json` (every part of every option, marked with the option
  it belongs to and the name of its colour) and, in Python, `clio_motion.rig.dressed(rig, wear,
  colors, build)`, `wear_of` and `wardrobe`. `spec/looks.json` has 45 people dressed this way
  and that with the parts the reference makes of each; `python/tests/test_wardrobe.py`
  reproduces them. The C core moves bodies and knows nothing of clothes: C draws a person as
  it comes.
- A height is not the core's: the body is one size (1.70 m to the top of the head) and a
  shorter or taller person is that body scaled by whoever draws it.
- Checked: 2 more recorded runs for the woman (102; 4,176 poses; 1,392 skeletons; 529 clips);
  everything recorded before is unchanged.

## 0.26.0

People for a crowd.

- Four characters who are not soldiers: `person` (plain clothes), `technician` (an overall, a hard
  hat, a bright band, boots), `scientist` (a lab coat) and `hazmat` (a suit with a hood, a visor
  and an air tank). They are the soldier's body dressed otherwise - the same skeleton, gaits,
  jumps, ladders, ledges, riding, fists, hits and falls - and a little slower at a run
  (5.2 m/s). Their models are the bench's simple ones.
- Three kits for them, and only for them (a soldier asked for one keeps his weapons, a person
  asked for a rifle keeps what he has): `hands` (nothing), `case` (a case in the right hand - a
  briefcase for the person and the scientist, a thicker tool box for the technician and the one in
  the hazmat suit; it swings a little with the arm) and `trolley` (a case on wheels pulled by its
  handle: the hand stays low behind, the axle is on the ground wherever the ground is, and it is
  taken at a jog at most). They are in the hand whether or not `armed` is asked; fists up, a
  crate, a ladder or a change of kit lets them go; a body that falls drops them.
- The thing carried has a joint, `Case`. Rigs and templates: `person`, `person_case`,
  `person_trolley` and the same for the others (the technician starts with the case).
- Clips: people have no `attack`, `reload` or `throw`; the rest are a soldier's.
- C: `CM_KIT_HANDS`, `CM_KIT_CASE`, `CM_KIT_TROLLEY`, `CM_PROP_CASE`, `CM_PROP_TROLLEY`, and
  `mount_civil` in `cm_character`. The flat interface takes the kits as 4, 5 and 6. A library
  older than this does not know the four people: `native.Body("person")` says so.
- Checked: 12 more recorded runs (100 in all, 4,086 poses; 1,362 skeletons; 466 clips), which C
  and Python reproduce as before; the 88 earlier runs, their skeletons, the 214 earlier clips and
  every earlier template are unchanged to the byte. `js/test/people_test.js` checks the hand on
  the handle, the wheels on the ground, the pace, the clothes and the joints.
- Gait Bench: the four people, and their kits under "In the hands".
- A rig lists only the image parts it has (a person with empty hands has no case to draw).
- The release workflow has run now: 0.25.0's library built for all eight machines (Linux x64 and
  arm64, macOS universal, Windows x64 and arm64, three Android ABIs) and passed
  `python/tests/test_native.py` on those that can run it there.
- Its release job adds the zips and `checksums.txt` to a release that is already there instead of
  failing (a release made by hand on GitHub, which also makes the tag, was left without files).
  To release, push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.

## 0.25.0

The C core under other languages: a shared library, and Python loading it.

- C: a flat interface for programs that load the library at run time (`cm_body_...` in
  `clio_motion.h`): a body behind calls on plain numbers - its ground (flat, waves, a grid of
  heights), steps with the inputs as 82 numbers, the calls that change mode, riding, state,
  events, joints, moves, a model's corners and a skin's. `make shared` builds
  `libclio_motion.so` / `.dylib`, `build.bat` `clio_motion.dll`; it exports that interface only.
  On Linux it asks for the oldest maths functions, so it loads on old systems.
- Python: `clio_motion.native` finds the library, checks it against the Python on a short walk,
  and runs bodies in it (`Body`, `bind`, `Skin`, `encode`): 30 to 40 times as fast.
- Checked: `c/test_api.c` uses every call on every character; `python/tests/test_native.py`
  plays the 88 recorded runs through the library from Python and gets the reference's 1,192
  skeletons, its events and modes, and compares corners, a skin and a grid ground with the
  Python's.
- `.github/workflows/release.yml`: builds the library for Linux, macOS, Windows and Android,
  runs that test where it can, keeps the builds as artifacts of every push, and makes a release
  for a tag `vX.Y.Z`. Written after CLIo Picture's; not yet run.
- Fixed: `make CFLAGS=...` dropped `-ffp-contract=off`.

## 0.24.0

For CLIo's second step with the library: bodies in lines.

- Python, `clio_motion.mesh.lines(rig)`: the stand-in model for a display that draws lines - the
  outlines of its thick parts, one line for each thin one (30 to 150 lines a body). `place` and
  `rest` take it.
- `mesh.build`: a ball is a double pyramid unless it is one of the body's big ones (a head, a
  hull), which keeps two rings at every number of sides.
- In CLIo (its own repository): fliers and swimmers, a model of your own on a skeleton
  (`--import-model FILE --motion SKELETON`), models in a level's lines, bodies run live
  (`Actor`) and a demo clip of a crowd of them.

## 0.23.0

In CLIo: models that walk, attack and fall by rule. Clips and a model in triangles, in Python.

- CLIo hook. A model in a CLIo game's `models.json` with `"motion": "hyena"` (or an object:
  character, kit, style, clips, detail, scale) is drawn and moved by this library, which CLIo
  carries as `engine/motion/clio_motion/`. `tools/clio/carry.py` puts this version into a
  checkout of CLIo. The change to CLIo itself is in CLIo's repository.
- Python, `clio_motion.clips`: `record`, `record_all`, `names`, `sample`, `shift_pose`. A port of
  the baker's recorder; all 214 clips of the twelve characters and the soldier's kits come out
  pose for pose (`spec/clips.txt`, `python/tests/test_clips.py`).
- Python, `clio_motion.mesh`: `build`, `place`, `rest`. The stand-in model as triangles, every
  corner bound to one joint (`python/tests/test_mesh.py`). `python/examples/clip_obj.py` writes
  a clip as `.obj` files.
- Fixed, in all three versions: a standing or turning body with mirrored legs (the octopus, the
  scorpion) chose which foot to bring back under it by the last digit of a sum, so JavaScript,
  C and Python could step with different legs. Of feet equally badly placed the first is now
  taken. The 85 runs recorded before are unchanged to the byte; three new ones (many-legged
  bodies turning on the spot) fail in C and in Python without the rule.
- `spec/`: 88 runs (3,576 poses), 28 ground replays, 1,192 skeletons, 214 clips.

## 0.22.0

The skeleton of a pose, live, in C and Python (stage 5a): what an engine needs to show a
character while the core runs.

- C: `cm_skeleton_step` gives every joint of a pose (place and axes, in the rig's order and
  names); `cm_joint_move` the matrix that takes a model's bone from the template pose to where it
  is now; `cm_skeleton_parts` and `cm_parts_order` the parts the joints carry, back to front for a
  view, with their shade; `cm_part_place` where a part's picture goes on the screen. The rigs are
  data: `cm_rig_find`, `cm_rig_for`. New sources `clio_motion_rig.c` and `clio_motion_rigs.c`.
- Python: the same as `clio_motion.rig` (`skeleton`, `joint_move`, `parts`, `order`,
  `part_place`, `rigs`), with `rigs.json` in the package.
- JavaScript reference: `liveSkeleton`, `liveParts`, `jointMove`, `rigData` in `js/bake.js`;
  `GaitRig.LOOK`.
- `spec/rigs.json`: every character's and kit's joints, template pose and parts as data.
  `spec/skeleton/`: the skeleton of every third recorded pose (1,154), which both ports reproduce.
  160 kernel vectors for `partPlace` (1,142 in all).
- Examples: `c/examples/live2d_svg.c` and `python/examples/live2d_svg.py` draw a character live
  and write the same SVG file, byte for byte, for all twelve characters.
- Cutout files: `pictures` (each drawn part's picture as `partPlace` wants it) and
  `sprites[i].rigPart`, for drawing live instead of from the clips.
- Godot cutout player: reads a picture the project has not imported.
  `tools/godot/check_cutout.gd` with `expect_cutout.js` compares it with the tested player. Both
  scripts are still not run in Godot.
- Tests: `js/test/skeleton_test.js` in the usual run; the C and Python whole-body tests also
  check the skeletons.

## 0.21.0

A drawn character, live in 2D and as a cutout; weights for a model in Blender.

- Live 2D (JavaScript): `GaitRig.sprites` lists what to draw for a pose, back to front, with the
  pictures of a drawn character if given; `GaitRig.drawSprites` draws the list on a canvas.
  `js/drawing.js` (`GaitDrawing.read`) is the reader of drawn characters, moved out of the bench
  so a game can use it. `examples/live2d.html`: the core running, a drawing loaded, arrow keys.
- 2D cutout: `<name>_cutout.png` (every part a picture, packed into one file) and
  `<name>_cutout.json` (where each picture is in every frame of every clip), written by the baker
  and by Gait Bench's Export, with the drawn parts when a drawing is loaded. `js/cutout.js` is a
  complete player with no dependencies; `examples/cutout.html` shows it;
  `tools/godot/clio_cutout.gd` is the same for Godot 4 (not yet run in Godot).
- Blender add-on, Bind: By Nearness (each vertex to the template part it is nearest, blended
  across joints, never across to a limb that is not next to it), Whole Pieces (each loose piece
  wholly to one bone, for machines), Automatic (Blender's automatic weights with the bones for
  carried things left out). A mesh object named after a bone is bound wholly to it.
- Rig files mark the joints for carried things (`carried`).
- `notes/skinning-organic-models.md`: what an organic model still lacks (a number for how far
  each joint is bent, corrective shapes, wrinkle maps, helper bones, things that swing) and how
  each could be added.
- Tests: `js/test/cutout_test.js` in the usual run; the Blender test now binds meshes all three
  ways.

## 0.20.0

Templates for artists: your own drawing or model on a character's skeleton, with every clip.

- 2D, Inkscape: `templates/2d/<character>.svg`, a locked guide layer with the figure and its
  bones, and one empty layer for each image part. Gait Bench reads the drawn file ("Load a
  drawing"): every layer with something in it becomes the picture of its part, held to its bone at
  the joint, and the sprite sheet is baked from it. A part may be bigger than the figure's.
- 3D, Blender: `templates/3d/<name>.rig.json` (the skeleton as data) and `<name>.glb` (the
  skeleton with a stand-in model), for every character and each of the soldier's kits.
  `tools/blender/clio_motion_blender.py`, an add-on: Import Rig, Check (bones, parents, places,
  weights, with reasons), Export.
- Clips onto a model of your own: `node tools/gaitbake.js <character> --model my.glb`, or
  "Put the clips on my model" in the bench. The model's bones may point any way (Blender turns
  them); each joint is given the movement its rig joint makes in the world. Bones of your own
  follow the rig bone above them.
- The template pose: standing still, the two halves of the body alike to the micron, a biped's
  arms straight, out and down.
- A new style setting in all three versions, `still` (0 to 1): takes the life out of a standing
  body (no shifting of weight, no breathing, no looking about). 0, the usual, changes nothing:
  the 82 earlier replays are the same to the byte. Replays can now carry a style (an `s` line);
  three new runs use it (85 in all, 3,462 poses).
- The baker's skinned `.glb`: a joint that slides in any clip now has its place written in every
  clip. Blender leaves unwritten channels as the last clip had them, which showed some clips
  wrong; engines were not affected. Joints are now exactly where the rig puts them (they were up
  to 3 mm out); the files are about a sixth larger.
- Gait Bench: "Load a drawing", "Save the template", "Save the 3D template", "Put the clips on
  my model".
- Tests: `js/test/template_test.js` and a check that `templates/` is what the code makes now, in
  the usual run; `tools/blender/test_addon.py` takes the add-on, the baker and playback in
  Blender the whole way round (Blender 5.0.1; needs `pip install bpy`, so it is not in CI).

## 0.19.0

- C99 and Python, stage 4b: the ragdoll and riding. With this both do everything the JavaScript
  reference does.
  - The ragdoll: `in.die` / `"die"` hands the body to it from the ground, the air, the water, a
    ladder or a ledge, for every character (limp tails and claws, weapons let go, wings folded);
    `cm_stand` / `stand`.
  - Riding: `cm_mount_up` / `mount_up`, `cm_dismount` / `dismount`; the rider is stepped after
    the mount. The seat spring, stirrups, reins and weapons from the saddle as in the reference.
- Reference: a ragdoll point within a tenth of a micron of the ground counts as touching it, so
  that every language and maths library decides contact alike. Motion is unchanged to the eye;
  the earlier regression outputs are unchanged.
- `spec/body/`: 82 replays (3,360 poses). 15 new runs knock down every character; 5 have a rider
  (the mount's character, inputs and calls are in the replay: `m`, `j` and `d` lines). The input
  line has grown to 82 numbers (`die` and its push) and the event tally to 22 (`die`, `mount`,
  `dismount`). `spec/golden/` is no longer used.
- C: the state keeps the last pose and the ragdoll (about 24 KB). The whole-body test runs clean
  under the address and undefined-behaviour sanitizers and valgrind.
- `notes/groups-and-vehicles.md`: design notes on flocks and swarms that lose members, on what a
  game's squad AI can be offered, and on vehicles.

## 0.18.0

- C99 and Python, stage 4a: off the ground. Swimming (the octopus: jets, depth, arms as chains),
  flight (the wasp and the dragon: wingbeat, glide, bank, hanging legs, attacks in the air), the
  ladder (hands and feet on real rungs) and the ledge grab (hang, pull up, drop). `cm_step` and
  `step` follow a character through whichever of these it is in. Both reproduce 61 replays.
- `spec/body/`: replays now carry the calls that change mode, a ladder as data, and the mode in
  every sample; seven more recorded runs (62 in all).

## 0.17.0

- A horse: walk, trot and gallop, a tail of hair, a saddle. It runs in the C and Python versions
  as it is (the characters are data).
- Riding (JavaScript reference): `mountUp`, `dismount`, a `ride` mode. A soldier on the horse, the
  spider mech or the dragon, on the ground and in the air; reins; weapons from the saddle.
  In Gait Bench: a Horse tab, and "Put a rider on" for the horse, the spider mech and the dragon.
- Drawing: eyes and visors go behind a head that is turned away (three-quarter view), on every
  character.
- `spec/`: two runs for the horse (55 in all).

## 0.16.0

- C99 and Python, stage 3b: every character whole on the ground. Animals (hyena, raptor, dragon):
  bending spine, neck, head and jaw, the tail as a chain with follow-through, bite and pounce.
  Arthropods (scorpion, mantis, wasp): claws, the pinch, the sting that arches over the back.
  The octopus: mantle, eight arms as curves, grab and ink. The quadruped robot and the spider
  mech with their guns. Folded wings on the ground. Both reproduce 48 whole-body replays.
- `spec/`: ten more recorded runs (53 in all); runs that stay on the ground are kept once, in
  `spec/body/`.

## 0.15.0

- C99 and Python, stage 3a: upright bodies whole (`cm_step`, `step`). The soldier's spine, head,
  arms and sideways aim; rifle, two pistols, sword and shield, held and stowed; firing, recoil and
  reloading; swings and the block; throwing; lifting and carrying a crate; the fighting stance and
  punches. The mech's hull and guns. Both reproduce 20 whole-body replays of the reference: every
  number of the pose, the count of each event, and what the events carry.
- `spec/body/`: whole-body replays; seven more recorded runs (43 in all), one of them for the
  weapon corner cases (firing dry, a reload refused and cancelled, a throw with pistols).
- Gait Bench: a copyright line; saving works as an ordinary download on a plain web page.

## 0.14.0

- C99 and Python, stage 2: the ground step (`cm_step_ground`, `step_ground`). Speed and turning,
  travel in any direction, the gait, foot planning with feet planted in the world, jumps and
  pounces, body height and pitch over uneven ground, leg inverse kinematics. Both reproduce the
  24 ground replays of the reference.
- `spec/ground/`: self-contained replays for stage 2; ten more recorded runs (36 in all).
- The built-in characters as a generated C table (`c/clio_motion_characters.c`).
- Reference: a corrective step now has its target from its first frame (`pose.legs[i].target`
  held an undefined x for one step).

## 0.13.0

- Ledge grab: `grabLedge`, hang, pull up, stand on top; `hang` and `climbup` clips; "Wall ahead"
  in Gait Bench.
- The project laid out as CLIo Motion: `js/` reference, `tools/`, `spec/`, `c/`, `python/`,
  `bench/`, `docs/`.
- `spec/`: characters as JSON, 921 test vectors for the numeric kernel, 26 recorded runs.
- C99 and Python, stage 1: the numeric kernel, agreeing with the reference on every vector.

## 0.12 and earlier

Built as the Gait Bench prototype: gaits, foot planting, aim and weapons, ladder, ragdoll, hands
and fists, the fistfight, the hyena, raptor, scorpion, octopus, mantis, wasp and dragon, tails,
swimming, flight, sword and shield, travel in any direction, ground that varies both ways.
