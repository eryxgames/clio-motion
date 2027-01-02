# Characters from a recipe

A recipe is one JSON text. It names bones, shapes and poses; the program does all exact work: the surface, how the skin
follows the bones, what it is made of and painted with, legs and arms that reach where they are told, clips that close, and a
report of what is wrong. Out comes a `.glb` with a skeleton, a skin, pictures on the skin and named clips, which also walks and
runs by itself.

**For a language model:** answer with one JSON object in a code block and nothing else in it. When the report comes back,
change what it names and send the whole recipe again. If you are shown the picture, look at it: the report does not know what
the character is supposed to look like.

**To run it:** paste it on the [Model Stage](https://eryxian.com/clio-motion/stage.html), or

    node tools/recipe.js my.json          # my.glb, my.png (pictures of it, at rest and in its clips), and the report

**Whole examples** are in [`examples/recipes`](../examples/recipes), and on the stage as buttons. People: `lamplighter` (coat, scarf, cap), `night-baker` (apron, rolled sleeves),
`brass-diver` (cloth and stiff metal), `tin-watchman` (all metal). Animals: `moss-hound`, `reef-lizard`, `post-heron` (two legs, a long neck), `ribbon-snake` (one chain). Things: `kettle-crab`
(six legs), `milking-stool` (three, with bones of its own), `pot-cactus` (none), `street-sweeper` (wheels on the body, and clips of its own). On wheels with springs: `ridge-scout`. To be ridden: `night-courier` (a motorcycle), `dune-skimmer` (a hovercycle).
Of tentacles: `tide-creeper` (creeps), `hook-slinger` (flings itself), `fog-walker` (on stilts), `lantern-burr` (rolls), `cellar-bloom` (flows), `red-chalice` (stays and strikes), `under-garden` (buried). [Ready pieces](#pieces-to-start-from) are further down.

## Where things are

- Metres and degrees. `y` is up, the ground is `y = 0`. It looks along **+z**, so its **left is +x**.
- **Write the left side only.** Every bone and shape of the left is there on the right too, mirrored. A shape on a bone in the
  middle is doubled with `"mirror": true` (eyes, ears, horns). A shape given for a right bone is there on the right only.
- Times in a clip go from 0 (its start) to 1 (its end), whatever its length.

## The smallest whole recipe

```json
{
  "name": "Gardener",
  "skeleton": { "like": "person", "height": 1.65 },
  "parts": [
    { "name": "body", "like": "skeleton", "color": "#c98f6b" },
    { "name": "overalls", "over": "body", "bones": ["Hips", "Spine", "Spine1", "LeftUpLeg", "LeftLeg"], "stop": { "LeftLeg": 0.9 }, "grow": 0.014, "color": "#4a6b8a", "material": "cloth" },
    { "name": "eyes", "color": "#1d1c1a", "shapes": [{ "ball": "Head", "at": [0.029, 0.112, 0.076], "r": 0.010, "mirror": true }] }
  ],
  "clips": {
    "Dig": { "seconds": 1.4, "poses": [
      { "at": 0,    "Spine1": { "lean": 16 }, "LeftHand": { "reach": [0.12, 0.92, 0.27] }, "RightHand": { "reach": [0.04, 1.08, 0.22] } },
      { "at": 0.45, "Spine": { "lean": 25 }, "Spine1": { "lean": 30 }, "Hips": { "move": [0, -0.16, -0.10] }, "LeftHand": { "reach": [0.10, 0.70, 0.36] }, "RightHand": { "reach": [0.02, 0.80, 0.36] } },
      { "at": 0.75, "Spine": { "lean": 5 }, "Spine1": { "lean": 14, "turn": 30 }, "LeftHand": { "reach": [0.30, 1.00, 0.32] }, "RightHand": { "reach": [0.14, 1.02, 0.28] } }
    ] }
  }
}
```

The feet stay where they stand, and the knees bend by themselves when the hips go down. Walking, running and standing are put
into the file without being asked for.

## Bones

**`"skeleton": { "like": "person" }`** with any of `height` (1.75), `shoulders`, `hips`, `legs`, `arms`, `neck` (1 = as usual, 1.2 = a fifth
wider or longer), `armsDown` (40: how far below level the arms are held in the rest pose). A person's bones, for a height of 1.75:

| bone | place | | bone | place |
|---|---|---|---|---|
| `Hips` | 0, 0.95, 0 | | `LeftShoulder` | 0.03, 1.41, 0 |
| `Spine` | 0, 1.04, 0 | | `LeftArm` (upper arm) | 0.17, 1.40, -0.01 |
| `Spine1` | 0, 1.15, 0 | | `LeftForeArm` | 0.39, 1.22, -0.01 |
| `Spine2` (chest) | 0, 1.27, -0.01 | | `LeftHand` | 0.58, 1.06, 0 |
| `Neck` | 0, 1.45, -0.02 | | `LeftUpLeg` (thigh) | 0.09, 0.91, 0 |
| `Head` (to 1.75) | 0, 1.54, 0 | | `LeftLeg` (shin) | 0.10, 0.49, 0.01 |
| | | | `LeftFoot`, `LeftToeBase` | 0.10, 0.09, -0.02 and 0.11, 0.02, 0.10 |

**`"skeleton": { "like": "creature" }`** with `legs` (4; two for a bird, up to ten), `height` (of the hips, 0.7), `length` (hips to chest), `width` (between left
and right hips), `stance` (between left and right feet; both may be lists with a number for each pair of legs from the front, `[0.36, 0.45, 0.36]`: the legs in the middle of a round body begin
further out), `legBones` (3), `spine` (3: how many bones with `Hips` and `Chest`, so 4 has `Spine1` and `Spine2` between them; 1 gives a single `Body`), `tail`
(how many links), `tailLength`, `tailUp` (degrees), `neck` (how many links), `neckLength`, `neckUp`, `head` (its length, or `false`),
`jaw` (`true`). Its bones: `Hips`, `Spine1` ..., `Chest` (or `Body`); `LegL1_1`, `LegL1_2`, `LegL1_3` (the left leg nearest the front, from the body
to the foot), `LegL2_1` ...; `Tail_1` ...; `Head`, or with a neck `Head_1` ... of which the last is the skull; `Jaw`.
`node tools/recipe.js --bones my.json` prints where they all are.

**`"skeleton": { "like": "vehicle" }`** is for what goes on wheels: see [On wheels](#on-wheels). `"motorcycle"` and `"hovercycle"` are for what somebody sits astride: see [To be ridden](#to-be-ridden).

**`"bones"`** adds bones, or moves ready ones, or is the whole skeleton:

```json
"bones": {
  "Body":   [null, [0, 0.3, 0]],
  "Stem_1": ["Body", [0, 0.5, 0]],
  "HornL":  { "from": "Head", "by": [0.05, 0.18, 0.02], "end": [0.12, 1.9, 0.02] },
  "Scarf":  { "from": "Neck", "near": true, "through": [[0, 0, -0.08], [0, -0.15, -0.16], [0, -0.5, -0.18]], "links": 4 }
}
```

`[parent, place]` with the place in the model's space; `by` is measured from the parent's joint instead. `through` makes a chain, here
`Scarf_1` to `Scarf_4`; with `near` its places are measured from the parent. The first bone has the parent `null`. A bone reaches
to its child; the last one's `end` can be given. Names in pairs: `LeftWing`/`RightWing`, `EarL`/`EarR`, `EarL_1`/`EarR_1`.

**Chains hang.** Anything numbered (`Scarf_1`, `Scarf_2` ...; hair, a sash, ears, a tail) follows the body by itself, later and
softer from link to link, in every clip and when it walks. Do not animate it unless it is to do something of its own.

## Parts

A list of parts, each with a `name`, a `color` (`"#rrggbb"`) and `shapes`, or `like`, or `over`. `"faces"` beside `parts` is the number of
triangles in all (8000; 16000 on wheels, of which a wheel takes 1500 to 6000).

- **`"like": "skeleton"`** is a plain body for a ready skeleton, with `build` (1; 1.3 heavy, 0.85 slight). `"bones": [...]` takes only that of these
  bones, so that head and hands can be one colour and the rest another.
- **`"shapes": [...]`** of your own (below). In one part, the shapes of one limb, or of the trunk, melt into one skin; different limbs never
  grow together. `blend` is how roundly they melt (metres), `soft` how far the skin is shared out at a joint, `"skin": "hard"` lets every
  piece move stiffly with its bone: armour, machines, anything of wood or metal. `"skin": "hard"` beside `parts` means all.
- **`"over": "body"`** is clothing: the same surface, `grow` metres larger (0.012), so it bends with what is under it and never lets it show
  through. `bones` says over which bones; `"stop": { "LeftForeArm": 0.9 }` ends a sleeve or a trouser leg at that share of the bone;
  `"from": ["Spine", 0.1], "to": ["Spine", 0.6]` leaves a band: a belt, a cuff, a stripe. It can have `shapes` of its own too, and there can be a coat over a
  shirt and a belt over the coat.
- `material` and `paint` say what it is made of and what is on it ([below](#material-and-paint)); `rough` (0.85), `metal` (0) and `glow` (0 to 1, or a
  colour) go before what the material says.

### Shapes

Each begins with its kind and its bone. `at` is measured **from the bone's joint**, along the axes of the model; `along` begins it further
along the bone (0 its joint, 1 its end).

| shape | what it is |
|---|---|
| `{ "limb": "LeftArm", "r": [0.055, 0.045] }` | round, along the whole bone; `r` one thickness, or several from the joint to the end; `span: [0.4, 1]` a stretch of it |
| `{ "chain": "Tail", "r": [0.06, 0.05, 0.01] }` | the same along all links of a chain, named without its number |
| `{ "ball": "Head", "at": [0, 0.1, 0], "r": 0.1 }` | a ball |
| `{ "egg": "Head", "at": [0, 0.1, 0], "r": [0.08, 0.10, 0.09] }` | half its width, height and depth |
| `{ "rod": "Head", "at": [0, 0.05, 0.1], "to": [0, 0.03, 0.2], "r": [0.02, 0.01] }` | from one place to another |
| `{ "path": "Head", "through": [[...], [...], [...]], "r": [0.02, 0.005] }` | through several places: horns, handles, mouths |
| `{ "box": "Spine2", "at": [0, 0, -0.18], "size": [0.3, 0.4, 0.15], "round": 0.02 }` | whole width, height and depth |
| `{ "ring": "Neck", "r": [0.08, 0.02] }` | radius of the ring, thickness of its rim; it lies flat unless turned |
| `{ "wheel": "all" }`, `{ "spring": ["ShockL1", "RodL1"] }` | turned on a lathe, with edges of their own: see [On wheels](#on-wheels) |

All may have `turn: [x, y, z]` in degrees (egg, box, ring), `wide: 1.6` (limb, chain, rod, path: flat, so many times as wide as thick), a `color` of their own,
`"cut": true` (takes away instead of adding), and `"bones": ["Hips", "LeftUpLeg", "RightUpLeg"]` for one that several bones carry between them:
a skirt, a cape, the tail of a coat.

Sizes that look right on a person of 1.75: head 0.08 by 0.10 by 0.09 (half), neck 0.055, chest 0.165 by 0.12 by 0.11, waist 0.12, upper arm 0.055
to 0.043, forearm 0.043 to 0.030, thigh 0.088 to 0.058, shin 0.057 to 0.040, eyes 0.010 at `[0.03, 0.11, 0.08]` from the `Head` joint. Let every piece go a little into the one
it sits on.

## Material and paint

```json
{ "name": "coat", "over": "body", "color": "#8a2f2a", "material": "cloth", "paint": [
  { "stripes": "#d8b24a", "every": 0.10, "wide": 0.2, "on": ["LeftForeArm", "RightForeArm"] },
  { "letters": "07", "bone": "Spine2", "at": [0, 0.05, -0.12], "face": "back", "size": 0.12, "color": "#f2ead8" },
  { "wear": "#b0605a" }, { "dirt": "#4c3a30", "up": 0.5 }
] }
```

With a `material` or `paint` anywhere, the whole character gets pictures on its surface: colour, grain, roughness, metal, and shade in its hollows.
Nothing has to be said about how the surface is cut up. Patterns go along each bone and round it, whichever way the limb points, and run on
over every border.

**`"material": "wool"`**, one of `cloth`, `wool` (knitted), `leather`, `fur`, `skin`, `wood`, `bark`, `metal`, `rust`, `stone`, `clay`, `scales`, `feathers`, `plain`; or with more to say:
`{ "of": "fur", "size": 0.03, "much": 1.4, "rough": 0.9 }`. `size` is how large its grain is in metres (one stitch, one scale, one tuft), `much` how strongly
it shows (1). Fur, scales and feathers lie towards the end of the bone. A shape can have a `material` of its own: a buckle of metal on a belt of leather.

**`"paint": [...]`** is put on in this order, one over the other:

| paint | what it does |
|---|---|
| `{ "stripes": "#hex", "every": 0.07, "wide": 0.5 }` | rings round the limb; `wide` is their share of the distance, `at` moves them. `"way": "along"`: from end to end; `"way": "up"`: level, by height. `"wild": 0.6` as on a tiger |
| `{ "checks": "#hex", "every": 0.05, "second": "#hex" }` | bands both ways, with a thin line of the second colour: tartan |
| `{ "dots": "#hex", "every": 0.06, "r": 0.012 }` | in rows, set off against each other |
| `{ "spots": "#hex", "size": 0.08, "much": 0.4 }` | patches without order: a cow, moss, camouflage. `much` is the share they cover |
| `{ "fade": "#hex", "side": "down", "much": 0.8 }` | a belly, a back: `down`, `up`, `front`, `back`, `sides`. Or `"from": ["LeftLeg", 0], "to": ["LeftLeg", 1]`: along the way between two places, for dark paws or a pale tip |
| `{ "egg": "Head", "at": [...], "r": [...], "color": "#hex", "face": "front" }` | any shape, painted on instead of built: cheeks, a mouth, a patch over one eye, a visor. With `face` (`front`, `back`, `left`, `right`, `up`, `down`) it is pressed on from there, however deep the surface lies; without it only what is inside the shape is coloured. `soft` (metres) blurs its border, `raise` lifts it (`-0.003` sinks it), `glow`, `rough`, `metal`; `"shapes": [...]` for several at once |
| `{ "letters": "No 7", "bone": "Spine2", "at": [...], "size": 0.1, "face": "back", "color": "#hex" }` | capitals, figures and a few signs; `at` is their middle, `size` their height |
| `{ "wear": "#hex", "much": 0.6 }` | edges rubbed bare |
| `{ "dirt": "#hex", "much": 0.6, "up": 0.2 }` | in the hollows, and up to this height from the ground |

Every one of them can have `"on": [bones]`, only there, and `"in": { a shape }`, only inside it. A shape with a colour of its own keeps clear of stripes, checks,
dots, spots and fades (`"paint": true` on the shape: not so).

Choose the grain to be seen: on a person of 1.75 a stitch of 0.012 to 0.02 and a scale of 0.03 read well from a few steps away, true sizes do not. Two or
three layers are enough. Eyes are better built, mouths and cheeks better painted.

`"texture": 1024` beside `parts` is how many points wide the pictures are (2048 for a close view, 512 for a crowd, `false` for none), `"shade": 0.55` how dark the hollows are drawn,
`"tint": "#4a4568"` towards which colour. To paint over it yourself: `node tools/recipe.js my.json --maps` writes `my_base.png` and the others,
`--skin my_base.png` puts yours in; the Model Stage has two buttons for the same.

## Clips

```json
"clips": {
  "Wave": { "seconds": 1.6, "moves": { "LeftArm": { "side": 110 }, "LeftForeArm": { "bend": { "wave": 25, "times": 2, "mid": 60 } } } },
  "Bow":  { "seconds": 2, "loop": false, "poses": [ { "at": 0.4, "Spine": { "lean": 25 }, "Spine1": { "lean": 25 } }, { "at": 1, "Spine": { "lean": 0 }, "Spine1": { "lean": 0 } } ] }
}
```

A clip loops unless `"loop": false`. One that is done once and ends where it began is also done now and then by whoever plays a looping one on the Model Stage, so small habits are worth a clip (a sneeze, a look at the watch). It is written as **`poses`** (at a time, what each bone does; between them it goes over smoothly, and never
further than what is written; what the first pose does not name is at rest then, and `"RightHand": "rest"` in a pose takes a bone, a hand or a foot back there) or as **`moves`** (for each bone, how it goes through the clip), or both. A value in `moves` is

- a number: it stays so. `[[0, 0], [0.3, 40], [0.7, 40]]`: times and values. A loop comes back to its beginning by itself: leave the 1 out.
- `{ "wave": 20, "times": 2, "at": 0.25, "mid": 5 }`: 20 to either side of 5, twice in the clip, the first peak at 0.25. For a chain also `"delay": 0.07`, from link to link.
- `{ "spin": 2 }`: round and round, two whole turns in the clip; `-2` the other way. For a brush, a propeller, a key: with `turn`, on a bone that lies along the axle.
- `"hit"` as a third entry of a key, or `"hit": true` in a pose: it arrives at full speed and stops dead. For blows, stamps, landings.

What a bone can do, in degrees from where it is at rest. **The arms hang at rest**, elbows a little bent, whatever the rest pose of the skeleton is.

| | |
|---|---|
| `lean`, `nod`, `swing` | **trunk, neck, head, jaw: forwards and down** (a jaw opens). Arms and legs: the hand or foot goes **forwards**: an arm at 90 points straight ahead, at 170 up. A tail or an ear that lies lengthwise: up |
| `side`, `tilt` | **outwards**, away from the middle, the same for left and right: an arm at 90 is held out level. Trunk and head: to its left |
| `turn`, `twist` | about its own length: to its left; an arm or leg: outwards |
| `bend` | closes an elbow or a knee, always the right way round |
| `point` | the bone points that way, whatever its parent does: `"up"`, `"forward"`, `"out+down"`, or `[x, y, z]`; `"rest"` lets go |
| `drive` | a wheel: `"FrontWheelL": { "drive": true }` rolls forwards as far as the clip's `speed` takes it, on both sides. Its bone begins in the middle of the wheel and lies along the axle, outwards; the height of that is its radius. A number instead of `true` is whole turns |
| `move` | `[x, y, z]` in metres from its place. On the hips it moves the whole body |
| `size` | `1.2`, or `[x, y, z]`: stretches and squashes |

**Feet** (`LeftFoot`, or `LegL1` for a creature) stay where they stand. `"step": [0, 0.1, 0.3]` puts one there from its place: 0.3 forwards, 0.1 up. To step, give the
place in the air a pose of its own between the two on the ground. If the hips go up further than the legs are long, it has jumped and the feet come along.
A leg whose own bones are turned (`LeftUpLeg` ...) follows those instead, and `"feet": "free"` lets all legs go with the hips: for flips.

**Hands**: `"LeftHand": { "reach": [0.2, 1.3, 0.4] }` goes to that place in the model's space; `["Head", 0, 0.1, 0.12]` to one that moves along with a bone; `"rest"` lets go.
`{ "wave": [0.1, 0, 0], "times": 2, "mid": [0.4, 1.7, 0.1] }` goes to and fro about a place, so often in the clip: waving, stirring, wiping.
`"elbow": "down+back"` is where the elbow points. An arm of a person of 1.75 reaches 0.53 from the shoulder.

**A gait of its own**, besides the walk that is made anyway: `"steps": { "stride": 1.2, "down": 0.45, "lift": 0.12, "order": { "LeftFoot": 0, "RightFoot": 0.5 } }`. Every foot is on the
ground for the share `down`, going back at one speed, so it does not slide when the game moves the character at `stride / seconds` metres a second. `"way": [1, 0, 0]` goes sideways.

**A movement is for the bone that is named**, not for the other side, unlike bones and shapes. `"BrushL": { "turn": { "spin": -3 }, "mirror": true }` moves the right one too, mirrored;
`"RightArm": { "like": "LeftArm", "later": 0.5 }` does the same, mirrored, half a round later. `"trail": { "Scarf": { "delay": 0.1, "drag": 0.2, "stiff": 0.3 } }` changes how a chain
hangs in this clip, `"trail": false` stops it.

`"live": ["idle", "walk", "run", "jump"]` beside `clips` says which of the library's own motions go into the file (the first three if unsaid, `false` for none), `"manner"`: `"man"`, `"woman"`,
`"trained man"`, `"trained woman"`.

## On wheels

A body on wheels needs no clips. On the Model Stage, and in a game through [`js/wheels.js`](../js/README.md), it is driven: every wheel finds the ground under it, hangs on a spring of its
own, steers and turns as far as it has come, and the body nods, leans and climbs as they let it. For engines without that, `idle`, `drive`, `rough`, `left`, `right` and `jump` are written into the file.

```json
{
  "name": "Parcel cart",
  "kind": "machine",
  "skeleton": { "like": "vehicle", "wheels": 4, "radius": 0.16, "wide": 0.10, "base": 0.80, "track": 0.66, "height": 0.34, "turret": [0, 0.66, 0.28] },
  "drive": { "steer": "front", "speed": 5, "mass": 60, "travel": [0.06, 0.05] },
  "parts": [
    { "name": "wheels", "shapes": [{ "wheel": "all", "r": 0.16, "wide": 0.10, "tread": "ribs", "spokes": 5, "rimColor": "#d8dadb" }] },
    { "name": "springs", "shapes": [{ "spring": ["ShockL1", "RodL1"], "r": 0.022, "wire": 0.005, "color": "#c9a227" }, { "spring": ["ShockL2", "RodL2"], "r": 0.022, "wire": 0.005, "color": "#c9a227" }] },
    { "name": "arms", "color": "#3a3f44", "skin": "hard", "shapes": [{ "limb": "LinkL1", "r": 0.014 }, { "limb": "LinkL2", "r": 0.014 }, { "limb": "TopL1", "r": 0.011 }, { "limb": "TopL2", "r": 0.011 }, { "limb": "HubL1", "r": 0.03 }, { "limb": "HubL2", "r": 0.03 }] },
    { "name": "frame", "color": "#2b2f33", "skin": "hard", "shapes": [{ "box": "Body", "at": [0, -0.16, 0], "size": [0.26, 0.12, 1.00], "round": 0.03 }] },
    { "name": "box", "color": "#e8e4da", "skin": "hard", "paint": [{ "wear": "#9aa0a3", "much": 0.4 }], "shapes": [{ "box": "Body", "at": [0, 0.10, -0.05], "size": [0.46, 0.42, 0.90], "round": 0.05 }] },
    { "name": "eye", "color": "#20272c", "rough": 0.2, "shapes": [{ "rod": "Turret", "at": [0, -0.02, 0], "to": [0, 0.06, 0], "r": 0.05 }, { "box": "Head", "at": [0, 0, 0.02], "size": [0.14, 0.08, 0.10], "round": 0.02 }] }
  ]
}
```

**The skeleton** has `wheels` (4; 3 has one in front, in the middle; 6, 8), `radius` and `wide` of a wheel, `base` (first axle to last), `track` (left to right, middle of the wheels),
`height` (of the joint of `Body`), `inner` (how far apart the arms begin), `arms` (`false`: the wheels sit on the body), `turret` (`true`, or its place). Its bones: `Body`; for each wheel, numbered from the
front, `WheelL1`, and what it hangs on: `LinkL1` (the lower arm), `TopL1` (the upper one), `HubL1` (steers), `ShockL1` (on the body) and `RodL1` (on the arm), which slides into it; `Turret`, which turns, and
`Head`, which nods. Make the left side only: the right one is mirrored. The arms begin at `inner`, so something of the body has to be there for them to hang on. Antennas are chains called `Antenna` or `Aerial`: they whip.

**`wheel`**: `"all"` or one bone; `r`, `wide`, `rim` (how much of it is rim, 0.58), `tread` (`"blocks"`, `"ribs"`, `"plain"`), `spokes`, `color`, `rimColor`. **`spring`**: from one bone's joint to another's; `r` of the coil,
`wire`, `turns`, `color`. Both keep colours of their own and take no paint.

**`"drive"`** beside `skeleton` says how it goes: `steer` (`"front"`, `"all"`, `"none"`: it turns as a tank does), `speed` at the most (m/s), `mass` (kg), `travel` (`[in, out]`: how far a wheel may go up and hang down), `soft` (1;
0.5 wallows, 2 is stiff), `lock` (degrees, 34), `grip` (0.95), `wheels` that are driven (`"all"`, `"front"`, `"rear"`). All of it may be left out. (`"drive": true` inside a clip is something else: [one wheel in one clip](#clips).)

Any `.glb` whose bones have `Wheel` in their names, three of them or more, or two in a line, is driven the same way, if each bone begins in the middle of its wheel.

## To be ridden

A motorcycle or a hovercycle is made like a vehicle, and brings its rider's place with it: on the Model Stage a figure gets on at once, holds the bars, puts his feet on the pegs, leans into the curves, looks about and can shoot. Do not make a rider.

```json
{
  "name": "Errand scooter",
  "kind": "machine",
  "skeleton": { "like": "motorcycle", "radius": 0.24, "wide": [0.10, 0.12], "base": 1.24, "rake": 25, "seat": 0.76, "bars": 1.00, "grip": 0.30, "sit": -0.30, "pegs": [0.13, 0.35, 0.06] },
  "drive": { "speed": 25, "mass": 190, "travel": [0.09, 0.05], "bank": 42, "sound": "electric" },
  "parts": [
    { "name": "wheels", "shapes": [{ "wheel": "WheelM1", "tread": "ribs", "rimColor": "#d8dadb" }, { "wheel": "WheelM2", "tread": "ribs", "rimColor": "#d8dadb" }] },
    { "name": "fork", "color": "#33383c", "skin": "hard", "shapes": [{ "rod": "Fork", "at": [0, 0.10, -0.045], "to": [0, -0.26, 0.12], "r": 0.030 }, { "rod": "Slider", "at": [0.075, -0.02, 0.01], "to": [0.075, -0.30, 0.14], "r": 0.020, "mirror": true }, { "rod": "Slider", "at": [-0.075, -0.02, 0.01], "to": [0.075, -0.02, 0.01], "r": 0.020 }] },
    { "name": "bars", "color": "#1d1f21", "skin": "hard", "shapes": [{ "path": "Fork", "through": [[0, 0.10, -0.045], [0.14, 0.16, -0.07], [0.36, 0.18, -0.10]], "r": 0.014, "mirror": true }] },
    { "name": "arm", "color": "#33383c", "skin": "hard", "shapes": [{ "limb": "Swing", "r": 0.035 }] },
    { "name": "spring", "shapes": [{ "spring": ["ShockM2", "RodM2"], "r": 0.030, "color": "#d9651f" }] },
    { "name": "shell", "color": "#7fb3a6", "skin": "hard", "rough": 0.3, "shapes": [{ "box": "Body", "at": [0, 0.02, -0.32], "size": [0.28, 0.26, 0.62], "round": 0.10 }, { "box": "Body", "at": [0, -0.27, 0.04], "size": [0.38, 0.07, 0.52], "round": 0.03 }, { "box": "Body", "at": [0, -0.16, -0.20], "size": [0.16, 0.26, 0.16], "round": 0.04 }, { "box": "Body", "at": [0, 0.00, 0.30], "size": [0.34, 0.56, 0.06], "round": 0.03 }] },
    { "name": "seat", "color": "#4a2f22", "skin": "hard", "rough": 0.8, "shapes": [{ "box": "Body", "at": [0, 0.17, -0.27], "size": [0.24, 0.06, 0.56], "round": 0.03 }] }
  ]
}
```

**`"like": "motorcycle"`** has `radius`, `wide` (`[front, back]`), `base` (axle to axle), `rake` (degrees that the fork leans back), `seat` (height of it), `sit` (how far before or behind the middle he sits; behind is less than nothing), `bars` (height of the grips), `grip` (how far
each is from the middle), `head` (height of the steering head), `pegs` (the left one: `[x, y, z]`). Its bones: `Body`; `Fork`, which steers, with bars, lamp and mirrors on it; `Slider`, the lower half of the fork, which slides; `WheelM1`; `Swing`, the arm at the back; `WheelM2`; `ShockM2` and `RodM2` for its spring.

**`"like": "hovercycle"`** (or `"hoverbike"`) has no wheels: `lift` (metres of air under its lowest part, 0.35), and of the words above `base`, `rake`, `seat`, `sit`, `bars`, `grip`, `head`, `pegs`. Its bones: `Body`, and `Bars`, which steer. Rotors are bones of your own on `Body`, called `Rotor...` so that they go round. Build it at the height at which it floats.

**In `"drive"`**, besides the words for a vehicle: `bank` (degrees that it leans at the most, 44), `sound` (`"engine"`, `"electric"`, `"hover"`), and `seat`, `bars`, `pegs` as places in the model, if the ones from the skeleton do not fit what you built.

- The grips end where `bars` and `grip` say: lead the handlebar there (in the example to 0.30 and beyond at a height of 1.00).
- He needs room: nothing higher than the seat where his thighs are, and nothing over the pegs.
- It has to look right from both sides, and from above in a curve. Leave 3 cm between what steers or slides and what does not.
- A wheel under a mudguard needs the `travel` as room over it.

## Of tentacles

A creature that is nothing but arms round something soft. On the Model Stage, and in a game through [`js/tentacles.js`](../js/README.md), only its arms move it: they are shot out, take hold, pull and push; it swings, leaps, rolls or flows, and it can catch, carry and throw things
and people. It needs no clips and no poses. For engines without that, `idle`, `move`, `strike` and (buried ones) `up` are written into the file.

```json
{
  "name": "Well dweller",
  "skeleton": { "like": "tentacles", "arms": 8, "length": 0.9, "body": 0.20, "spread": "skirt" },
  "drive": { "style": "crawl", "nerve": 0.6 },
  "parts": [
    { "name": "arms", "shapes": [{ "arms": "all", "r": [0.045, 0.024, 0.007], "color": "#35506b", "under": "#c9b9a6", "tip": "#1c2a3a", "suckers": 2 }] },
    { "name": "sack", "color": "#35506b", "rough": 0.3, "blend": 0.07, "paint": [{ "spots": "#1c2a3a", "size": 0.04, "much": 0.4 }], "shapes": [
      { "ball": "Core", "r": 0.12 },
      { "egg": "Core_5", "at": [0, 0.07, -0.08], "r": [0.13, 0.13, 0.18] }
    ] },
    { "name": "eyes", "color": "#f2e9c9", "glow": 0.4, "shapes": [{ "ball": "Core_1", "at": [0.075, 0.115, 0.02], "r": 0.028, "mirror": true }] }
  ]
}
```

**The skeleton** has `arms` (how many, 3 to 40), `length` (of one, metres), `links` (bones in each, 12; 14 to 16 for long ones), `body` (the radius of the soft middle), `spread`: `"ball"` (all round), `"ring"`, `"skirt"` (round and down), `"under"`, `"crown"` (upwards), and `vary` (0.12: how uneven
they are in length and place). Its bones: `Body`; `Core_1` to `Core_6`, soft lumps in front, behind, left, right, above and below, which go their own ways a little; and `Tentacle1_1`, `Tentacle1_2` ... Put eyes, teeth and humps on a `Core` bone: front is `Core_1`, top is `Core_5`.
There is no left and right among the arms.

**`"arms": "all"`** (or numbers, `[1, 2, 3]`) is the shape for them: a tube with `r` from root to tip (two numbers or more), `flare` (0.35: thicker where it grows out), `club` (0: 1 makes the end twice as thick, as a squid's catching arms have it), `suckers` (rows of them on the under side, 1 to 4), `hooks` (rows, 1 to 3),
`from` (where along the arm these begin), `rings` (ridges round it, as on a worm), and the colours `color`, `under`, `tip`, `inner` (in the suckers), `rim` (of the suckers, or the hooks), `bands` with `bandColor`, and `glow` (`true` or a colour: the tips shine). `rough` is 0.34: wet. They take no paint and no material.

**`{ "ball": "Core", "r": 0.2 }`** puts one on each of the six lumps. That is the body, with `"blend"` in the part so that they run together; without it nothing flows.

**`"drive"`**: `style` is how it goes:

| | |
|---|---|
| `"crawl"` | on its belly, each arm for itself, as an octopus does |
| `"haul"` | arms shot far ahead, and itself flung after them; swings where there is something above it |
| `"stilt"` | high up, on bundles of arms (`bundle`: how many in each, 3); give it 14 arms or more, and long ones |
| `"tumble"` | rolls over its arms; give it 18 or more, short ones, `"spread": "ball"` |
| `"ooze"` | flows, in slow beats; a large `body` and many thin arms |
| `"lurk"` | stays where it is and strikes; `"spread": "crown"` |
| `"buried"` | only its arms come out of the ground, round what they are after; build it as for `"lurk"`, its body is never seen |

and besides: `nerve` (0 calm to 1 frantic), `stretch` (2.3: how many times as long an arm can get), `firm` (0 runny to 1 hard), `speed` at the most (m/s), `mass` (kg; otherwise worked out from its size).

Any `.glb` with three lines of bones or more called `Tentacle1_1`, `Tentacle1_2` ... (or `Arm1_1`, `Tendril1_1`, `Feeler1_1`), at least four in each, is moved the same way, if the library knows no legs or arms in it.

## Pieces to start from

Each of these is a part of a recipe that works as it stands. `parts` are added to the parts of yours, `bones` and `clips` to its bones and clips; `paint` and `material`
belong into one of its parts. Sizes are for a person of 1.75. The Model Stage puts them into the recipe on the page with one press.

### On a person

**Short hair.** Two eggs a little larger than the head and further back.
```json
{ "parts": [{ "name": "hair", "color": "#5b3a24", "material": "fur", "shapes": [
  { "egg": "Head", "at": [0, 0.125, -0.020], "r": [0.090, 0.078, 0.084] }, { "egg": "Head", "at": [0, 0.070, -0.052], "r": [0.070, 0.050, 0.046] } ] }] }
```
**A long plait.** A chain hangs and swings by itself; it needs a part to be seen.
```json
{ "bones": { "Plait": { "from": "Head", "near": true, "through": [[0, 0.06, -0.09], [0, -0.03, -0.14], [0, -0.20, -0.16], [0, -0.40, -0.16]], "links": 4 } },
  "parts": [{ "name": "plait", "color": "#5b3a24", "material": { "of": "wool", "size": 0.03, "much": 1.4 }, "shapes": [{ "chain": "Plait", "r": [0.030, 0.034, 0.028, 0.010] }] }] }
```
**A hat with a brim.** The brim is a flat egg.
```json
{ "parts": [{ "name": "hat", "color": "#6d5233", "material": "cloth", "shapes": [
  { "egg": "Head", "at": [0, 0.205, -0.010], "r": [0.092, 0.075, 0.098] }, { "egg": "Head", "at": [0, 0.170, -0.005], "r": [0.190, 0.014, 0.200] },
  { "ring": "Head", "at": [0, 0.184, -0.008], "r": [0.092, 0.010], "color": "#2d241b" } ] }] }
```
**Glasses.** Two rings turned upright and a bridge.
```json
{ "parts": [{ "name": "glasses", "color": "#1f2326", "material": "metal", "skin": "hard", "shapes": [
  { "ring": "Head", "at": [0.034, 0.110, 0.098], "r": [0.022, 0.0045], "turn": [90, 0, 0], "mirror": true }, { "rod": "Head", "at": [-0.012, 0.113, 0.100], "to": [0.012, 0.113, 0.100], "r": 0.004 },
  { "rod": "Head", "at": [0.055, 0.112, 0.092], "to": [0.086, 0.108, -0.005], "r": 0.004, "mirror": true } ] }] }
```
**A backpack.** A box on the chest bone, behind; the straps are bands over the body.
```json
{ "parts": [{ "name": "backpack", "color": "#4f6a4a", "material": "cloth", "skin": "hard", "paint": [{ "wear": "#8fa585" }], "shapes": [
  { "box": "Spine2", "at": [0, -0.06, -0.185], "size": [0.30, 0.38, 0.17], "round": 0.05 }, { "box": "Spine2", "at": [0, -0.12, -0.275], "size": [0.22, 0.18, 0.07], "round": 0.025 },
  { "rod": "Spine2", "at": [-0.12, 0.155, -0.18], "to": [0.12, 0.155, -0.18], "r": 0.045, "color": "#b98a4a" },
  { "path": "Spine2", "through": [[0.085, 0.135, -0.13], [0.100, 0.150, 0.02], [0.105, 0.05, 0.125], [0.115, -0.10, 0.10], [0.13, -0.18, -0.12]], "r": 0.014, "wide": 1.8, "mirror": true, "color": "#6b4327", "material": "leather" } ] }] }
```
**A robe down to the shins.** The skirt is one shape that three bones carry between them.
```json
{ "parts": [{ "name": "robe", "color": "#5a4a7c", "material": "cloth", "paint": [{ "fade": "#d9b85a", "from": ["LeftLeg", 0.3], "to": ["LeftLeg", 0.7], "much": 0.6 }], "shapes": [
  { "rod": "Hips", "at": [0, 0.06, 0], "to": [0, -0.62, 0], "r": [0.150, 0.165, 0.200], "wide": 1.25, "bones": ["Hips", "LeftUpLeg", "RightUpLeg", "LeftLeg", "RightLeg"] } ] }] }
```
**A cape.** Three chains side by side would be a lot of bones; one with a wide, flat body does.
```json
{ "bones": { "Cape": { "from": "Spine2", "near": true, "through": [[0, 0.13, -0.13], [0, -0.05, -0.19], [0, -0.35, -0.22], [0, -0.70, -0.24], [0, -0.98, -0.25]], "links": 5 } },
  "parts": [{ "name": "cape", "color": "#8a2f2a", "material": "cloth", "shapes": [{ "chain": "Cape", "r": [0.024, 0.026, 0.026, 0.024, 0.020], "wide": 8 }, { "ring": "Neck", "at": [0, -0.03, 0.01], "r": [0.092, 0.026] }] }] }
```
**Shoulder plates.** `"skin": "hard"`: they move with the arm and do not bend.
```json
{ "parts": [{ "name": "plates", "color": "#8d9297", "material": "metal", "skin": "hard", "paint": [{ "wear": "#d5d9dc" }, { "dirt": "#3c3a34" }], "shapes": [
  { "egg": "LeftArm", "at": [0.030, 0.022, 0], "r": [0.098, 0.074, 0.100], "turn": [0, 0, -36] }, { "egg": "LeftArm", "along": 0.42, "at": [0.012, 0.012, 0], "r": [0.070, 0.050, 0.078], "turn": [0, 0, -40] } ] }] }
```

**A key in the back.** What goes round has a bone that lies along its axle, so that `turn` is about it; `spin` counts whole turns. Brushes and propellers are made the same way; a wheel on the ground takes `drive`.
```json
{ "bones": { "Key": { "from": "Spine1", "near": true, "by": [0, 0.03, -0.17], "end": [0, 1.18, -0.40] } },
  "parts": [{ "name": "key", "color": "#c9a24a", "material": "metal", "skin": "hard", "shapes": [
    { "rod": "Key", "at": [0, 0, 0.08], "to": [0, 0, -0.10], "r": 0.013 }, { "ring": "Key", "at": [0.055, 0, -0.13], "r": [0.044, 0.013], "turn": [90, 0, 0] }, { "ring": "Key", "at": [-0.055, 0, -0.13], "r": [0.044, 0.013], "turn": [90, 0, 0] } ] }],
  "clips": { "Wound up": { "seconds": 1.5, "moves": { "Key": { "turn": { "spin": 1 } }, "Spine1": { "side": { "wave": 3, "times": 2 } }, "Head": { "turn": { "wave": 10, "times": 1 } } } } } }
```

### On an animal

**Horns.** A path that gets thinner; `mirror` makes the other one.
```json
{ "parts": [{ "name": "horns", "color": "#cbb58c", "rough": 0.5, "skin": "hard", "shapes": [
  { "path": "Head", "through": [[0.045, 0.060, 0.02], [0.110, 0.130, -0.01], [0.115, 0.220, 0.03]], "r": [0.022, 0.015, 0.003], "mirror": true } ] }] }
```
**Ears that hang.** A chain on the left side: the right one comes by itself.
```json
{ "bones": { "EarL": { "from": "Head", "near": true, "through": [[0.055, 0.060, 0.02], [0.115, 0.045, 0.01], [0.135, -0.045, 0.01]], "links": 2 } },
  "parts": [{ "name": "ears", "color": "#6a4a34", "material": "fur", "shapes": [{ "chain": "EarL", "r": [0.024, 0.030, 0.012], "wide": 1.8 }] }] }
```
**Spikes down the back.** One shape for each place, on the bone that is nearest.
```json
{ "parts": [{ "name": "spikes", "color": "#d8c9a0", "rough": 0.5, "skin": "hard", "shapes": [
  { "rod": "Chest", "at": [0, 0.08, 0.06], "to": [0, 0.26, 0.00], "r": [0.034, 0.004] }, { "rod": "Chest", "at": [0, 0.08, -0.06], "to": [0, 0.28, -0.13], "r": [0.036, 0.004] },
  { "rod": "Hips", "at": [0, 0.08, 0.10], "to": [0, 0.27, 0.03], "r": [0.036, 0.004] }, { "rod": "Hips", "at": [0, 0.08, -0.03], "to": [0, 0.23, -0.11], "r": [0.030, 0.004] } ] }] }
```
**Eyes that glow.** `glow` belongs to a part, so they are one of their own.
```json
{ "parts": [{ "name": "eyes", "color": "#ffd76a", "glow": 0.9, "shapes": [{ "ball": "Head", "at": [0.052, 0.040, 0.075], "r": 0.016, "mirror": true }] }] }
```

### On a vehicle

**Wheels for the ground.** Blocks for soil and stones; `"ribs"` for a road, `"plain"` for a toy. Without `r` and `wide` they are as large as the skeleton has them.
```json
{ "parts": [{ "name": "wheels", "shapes": [{ "wheel": "all", "tread": "blocks", "spokes": 6, "rimColor": "#8d9296" }] }] }
```
**Springs in two colours.** Wire round the line from the body to the arm, the damper inside it and its bright rod.
```json
{ "parts": [{ "name": "springs", "shapes": [{ "spring": ["ShockL1", "RodL1"], "color": "#d9651f" }, { "spring": ["ShockL2", "RodL2"], "color": "#d9651f" }] },
  { "name": "dampers", "color": "#1f2124", "skin": "hard", "shapes": [{ "limb": "ShockL1", "r": 0.018, "along": [0, 0.55] }, { "limb": "ShockL2", "r": 0.018, "along": [0, 0.55] },
    { "limb": "RodL1", "r": 0.009, "along": [0, 0.75], "color": "#b9bcc0" }, { "limb": "RodL2", "r": 0.009, "along": [0, 0.75], "color": "#b9bcc0" }] }] }
```
**Arms and hubs.** What the wheels hang on. They end inside the body: give it something there.
```json
{ "parts": [{ "name": "arms", "color": "#34383c", "skin": "hard", "material": "metal", "rough": 0.5, "shapes": [{ "limb": "LinkL1", "r": 0.018 }, { "limb": "LinkL2", "r": 0.018 }, { "limb": "TopL1", "r": 0.014 }, { "limb": "TopL2", "r": 0.014 },
  { "limb": "HubL1", "r": 0.035 }, { "limb": "HubL2", "r": 0.035 }] }] }
```
**An antenna that whips.** A chain on the body; its name is what makes it stiff and springy.
```json
{ "bones": { "Antenna": { "from": "Body", "near": true, "through": [[0.12, 0.10, -0.30], [0.12, 0.60, -0.36]], "links": 4 } },
  "parts": [{ "name": "antenna", "color": "#151617", "shapes": [{ "chain": "Antenna", "r": [0.010, 0.004] }, { "ball": "Antenna_4", "at": [0, 0.125, -0.015], "r": 0.012, "color": "#d9651f" }] }] }
```
**Two eyes that look about.** For a vehicle with `"turret": true`: the post turns with `Turret`, the eyes nod with `Head`.
```json
{ "parts": [{ "name": "post", "color": "#33383c", "skin": "hard", "shapes": [{ "rod": "Turret", "at": [0, -0.03, 0], "to": [0, 0.10, 0], "r": 0.045 }] },
  { "name": "head", "color": "#454c52", "skin": "hard", "shapes": [{ "box": "Head", "at": [0, 0, 0.02], "size": [0.26, 0.11, 0.14], "round": 0.03 }] },
  { "name": "eyes", "color": "#0d1a24", "rough": 0.08, "shapes": [{ "ball": "Head", "at": [0.07, 0, 0.085], "r": 0.032, "mirror": true }] }] }
```

### On a motorcycle

**A fork.** Two legs on `Fork`, their lower halves on `Slider`, which goes up into them; a clamp on top and one below.
```json
{ "parts": [{ "name": "fork", "color": "#c9a45a", "skin": "hard", "material": "metal", "rough": 0.3, "shapes": [{ "rod": "Fork", "at": [0.096, 0.055, -0.027], "to": [0.096, -0.30, 0.147], "r": 0.023, "mirror": true }] },
  { "name": "sliders", "color": "#2a2d30", "skin": "hard", "material": "metal", "rough": 0.45, "shapes": [{ "rod": "Slider", "at": [0.096, 0.02, -0.01], "to": [0.096, -0.285, 0.139], "r": 0.030, "mirror": true }, { "rod": "Slider", "at": [-0.096, -0.285, 0.139], "to": [0.096, -0.285, 0.139], "r": 0.014 }] },
  { "name": "clamps", "color": "#1f2224", "skin": "hard", "material": "metal", "rough": 0.5, "shapes": [{ "box": "Fork", "at": [0, 0.045, -0.022], "size": [0.24, 0.028, 0.065], "round": 0.01 }, { "box": "Fork", "at": [0, -0.11, 0.054], "size": [0.24, 0.032, 0.065], "round": 0.01 }] }] }
```
**A handlebar with grips.** From the clamp up and out; the grips are black and a little thicker.
```json
{ "parts": [{ "name": "bars", "color": "#1f2224", "skin": "hard", "material": "metal", "rough": 0.5, "shapes": [{ "path": "Fork", "through": [[0, 0.085, -0.035], [0.11, 0.095, -0.045], [0.19, 0.150, -0.075], [0.28, 0.160, -0.095]], "r": 0.012, "mirror": true }] },
  { "name": "grips", "color": "#17181a", "skin": "hard", "rough": 0.9, "shapes": [{ "rod": "Fork", "at": [0.27, 0.160, -0.094], "to": [0.395, 0.160, -0.099], "r": 0.0165, "mirror": true }] }] }
```

### On its surface

**Worn metal.** Bright on the edges, dark in the hollows.
```json
{ "material": "metal", "paint": [{ "wear": "#d9d4c6", "much": 0.8 }, { "dirt": "#3a332a", "much": 0.7 }] }
```
**Left in the rain.** Rust in spots, and running down.
```json
{ "material": "metal", "paint": [{ "spots": "#8a4a26", "size": 0.10, "much": 0.35 }, { "dirt": "#5a2f1a", "much": 0.9 }] }
```
**A tiger.** Fur, a pale belly, and stripes that are not too regular (`wild`).
```json
{ "material": "fur", "paint": [{ "fade": "#f3e9d6", "side": "down", "much": 0.9 }, { "stripes": "#2a1d14", "every": 0.075, "wide": 0.32, "wild": 0.7 }] }
```
**A cow.** Large spots over two fifths of it.
```json
{ "material": "fur", "paint": [{ "spots": "#2b2320", "size": 0.20, "much": 0.42 }] }
```
**Camouflage.** Three layers of spots over each other, each smaller than the last.
```json
{ "material": "cloth", "paint": [{ "spots": "#4f5b3a", "size": 0.12, "much": 0.45 }, { "spots": "#8a7a55", "size": 0.09, "much": 0.30 }, { "spots": "#2f3328", "size": 0.07, "much": 0.20 }] }
```
**Knitted, with a pattern.** A coarse stitch (`size`), with bands and rows of dots over it.
```json
{ "material": { "of": "wool", "size": 0.016, "much": 1.2 }, "paint": [{ "stripes": "#f0e6d0", "every": 0.09, "wide": 0.35 }, { "dots": "#b5452f", "every": 0.045, "r": 0.008 }] }
```
**Scales with a pale belly.** Two fades: pale below, dark above.
```json
{ "material": { "of": "scales", "size": 0.030 }, "paint": [{ "fade": "#e9dfbd", "side": "down", "much": 0.95 }, { "fade": "#24382c", "side": "up", "much": 0.6 }] }
```
**Mud up to the knees.** `up` is how high it goes, in metres above the ground.
```json
{ "paint": [{ "dirt": "#5b452f", "much": 0.9, "up": 0.45 }] }
```

### Movements of a person

**A wave of the hand.** The hand goes to and fro about a place beside the head.
```json
{ "clips": { "Wave": { "seconds": 1.6, "moves": { "LeftHand": { "reach": { "wave": [0.11, -0.015, 0], "times": 2, "mid": [0.42, 1.72, 0.12] }, "elbow": "down+out" }, "Spine1": { "side": { "wave": 2, "mid": -4 } }, "Head": { "side": 7 } } } } }
```
**A bow.** The hips go back as the chest goes forward, or it would fall over.
```json
{ "clips": { "Bow": { "seconds": 2.2, "loop": false, "poses": [
  { "at": 0.40, "Hips": { "move": [0, -0.01, -0.06] }, "Spine": { "lean": 26 }, "Spine1": { "lean": 26 }, "Head": { "lean": 14 }, "RightHand": { "reach": ["Spine2", -0.02, -0.06, 0.17], "elbow": "out+down" } },
  { "at": 0.58, "Hips": { "move": [0, -0.01, -0.06] }, "Spine": { "lean": 27 }, "Spine1": { "lean": 27 }, "Head": { "lean": 14 }, "RightHand": { "reach": ["Spine2", -0.02, -0.06, 0.17], "elbow": "out+down" } },
  { "at": 1, "Hips": { "move": [0, 0, 0] }, "Spine": { "lean": 0 }, "Spine1": { "lean": 0 }, "Head": { "lean": 0 }, "RightHand": "rest" } ] } } }
```
**A leap for joy.** Down first, then up; the feet come along when the legs are stretched.
```json
{ "clips": { "Joy": { "seconds": 1.2, "loop": false, "poses": [
  { "at": 0.22, "Hips": { "move": [0, -0.20, 0] }, "Spine": { "lean": 16 }, "LeftArm": { "swing": -35 }, "RightArm": { "swing": -35 } },
  { "at": 0.50, "Hips": { "move": [0, 0.34, 0] }, "Spine": { "lean": -6 }, "Head": { "lean": -14 }, "LeftArm": { "side": 150 }, "RightArm": { "side": 150 } },
  { "at": 0.76, "Hips": { "move": [0, -0.14, 0] }, "Spine": { "lean": 12 }, "LeftArm": { "side": 40 }, "RightArm": { "side": 40 }, "hit": true },
  { "at": 1, "Hips": { "move": [0, 0, 0] }, "Spine": { "lean": 0 }, "Head": { "lean": 0 }, "LeftArm": { "side": 0 }, "RightArm": { "side": 0 } } ] } } }
```
**A kick.** The weight goes onto the other leg before the foot leaves the ground.
```json
{ "clips": { "Kick": { "seconds": 1.1, "loop": false, "poses": [
  { "at": 0.25, "Hips": { "move": [0.06, -0.03, 0.02], "turn": -14 }, "RightFoot": { "step": [-0.02, 0.20, -0.30] }, "LeftArm": { "swing": 34 }, "RightArm": { "swing": -26 } },
  { "at": 0.45, "Hips": { "move": [0.06, -0.01, 0.06], "turn": 16 }, "Spine1": { "lean": -8, "turn": -10 }, "RightFoot": { "step": [0.02, 0.52, 0.55] }, "LeftArm": { "swing": -30 }, "RightArm": { "swing": 32 }, "hit": true },
  { "at": 0.70, "Hips": { "move": [0.04, -0.03, 0.02], "turn": 4 }, "RightFoot": { "step": [0, 0.16, 0.10] } },
  { "at": 1, "Hips": { "move": [0, 0, 0], "turn": 0 }, "Spine1": { "lean": 0, "turn": 0 }, "RightFoot": "rest", "LeftArm": { "swing": 0 }, "RightArm": { "swing": 0 } } ] } } }
```
**On tiptoe.** A gait of its own, slow and high.
```json
{ "clips": { "Sneak": { "seconds": 1.7, "steps": { "stride": 0.85, "down": 0.62, "lift": 0.20 }, "moves": {
  "Hips": { "move": { "wave": [0, 0.015, 0], "times": 2, "mid": [0, -0.09, 0] } }, "Spine": { "lean": 12 }, "Spine1": { "lean": 12 }, "Head": { "lean": -14, "turn": { "wave": 26, "times": 1 } },
  "LeftArm": { "swing": 34 }, "RightArm": { "swing": 34 }, "LeftForeArm": { "bend": { "wave": 8, "mid": 88 } }, "RightForeArm": { "bend": { "wave": 8, "mid": 88, "at": 0.5 } } } } } }
```

### Movements of an animal

**It shakes itself.** From the head to the tail, one after the other.
```json
{ "clips": { "Shake": { "seconds": 0.8, "moves": { "Head": { "turn": { "wave": 26, "times": 4 } }, "Chest": { "tilt": { "wave": 9, "times": 4, "at": 0.03 } }, "Hips": { "tilt": { "wave": 7, "times": 4, "at": 0.07 } } } } } }
```
**It throws its head back and calls.** Down a little first; `hit` marks the moment of the call.
```json
{ "clips": { "Call": { "seconds": 2.4, "loop": false, "poses": [
  { "at": 0.20, "Head": { "lean": 16 }, "Hips": { "move": [0, -0.02, -0.02] } }, { "at": 0.42, "Head": { "lean": -48 }, "Chest": { "lean": -8 }, "hit": true },
  { "at": 0.74, "Head": { "lean": -44 }, "Chest": { "lean": -7 } }, { "at": 1, "Head": { "lean": 0 }, "Chest": { "lean": 0 }, "Hips": { "move": [0, 0, 0] } } ] } } }
```
**It bows down in front to play.** The whole body leans forward from the hips, twice a round, and the head looks up.
```json
{ "clips": { "Play": { "seconds": 1.6, "moves": { "Hips": { "lean": { "wave": 2, "times": 2, "mid": 15 }, "move": [0, 0.01, -0.06] }, "Head": { "lean": { "wave": 6, "times": 2, "mid": -22 }, "side": { "wave": 9, "times": 1 } } } } } }
```
**It wags its tail.** Animated, the tail no longer hangs in this clip.
```json
{ "clips": { "Wag": { "seconds": 0.9, "moves": { "Tail": { "side": { "wave": 13, "times": 2, "delay": 0.07 } }, "Hips": { "side": { "wave": 3, "times": 2, "at": 0.04 } } } } } }
```

### Movements of a vehicle

It drives by itself; a clip is for what it does besides.

**Looks round.** The turret turns, waits, and comes back; the head nods last.
```json
{ "clips": { "Look round": { "seconds": 3.2, "loop": false, "poses": [
  { "at": 0, "Turret": { "turn": 0 }, "Head": { "lean": 0 } }, { "at": 0.20, "Turret": { "turn": 70 } }, { "at": 0.38, "Turret": { "turn": 70 }, "Head": { "lean": 0 } },
  { "at": 0.62, "Turret": { "turn": -55 }, "Head": { "lean": 12 } }, { "at": 0.80, "Turret": { "turn": -55 }, "Head": { "lean": 12 } }, { "at": 1, "Turret": { "turn": 0 }, "Head": { "lean": 0 } } ] } } }
```

## What the report looks for

Bones that do not exist, on the wrong side or in a ring; shapes without a size; parts that float; bones that carry nothing; hands and feet that cannot
reach, and by how much; loops that do not close, or that jolt where they begin again; feet that slide or sink; skin that folds, is wrung or squeezed;
knees that bend forwards; hands and legs that go through the body, and how deep; anything that flips from one picture to the next. The same is done for any `.glb` with
`node tools/recipe.js --check any.glb`.

## What goes wrong most

- **A sum or a comment in the JSON.** Write 0.35, not 0.7/2.
- **`at` taken for a place in the model.** It is measured from the joint: the nose is `[0, 0.08, 0.1]` from `Head`, not at 1.62.
- **Everything the same thickness.** Limbs taper; a head is as deep as it is high; feet stick out to the front.
- **Only the arm moves.** In a blow or a throw the hips turn first, then the chest, then the arm; the other arm goes the other way; the weight goes onto one leg (`Hips` `move` a few
  centimetres). A person standing still still sways and breathes.
- **No wind-up.** Before a fast movement a slower one the other way (a third of the time), after it a little too far and back.
- **All keys at the same moment.** The head leads, the hand comes last: give them times of their own in `moves`.
- **A hand through the body.** Give the way round it a pose of its own. A hand that reaches across to the other side has the elbow in front by itself; `"elbow": "down+out"` helps in other cases.
- **Walking written by hand.** Leave it: it is made from the length of the legs.
