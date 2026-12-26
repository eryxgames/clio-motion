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
and right hips), `stance` (between left and right feet), `legBones` (3), `spine` (3: how many bones with `Hips` and `Chest`, so 4 has `Spine1` and `Spine2` between them; 1 gives a single `Body`), `tail`
(how many links), `tailLength`, `tailUp` (degrees), `neck` (how many links), `neckLength`, `neckUp`, `head` (its length, or `false`),
`jaw` (`true`). Its bones: `Hips`, `Spine1` ..., `Chest` (or `Body`); `LegL1_1`, `LegL1_2`, `LegL1_3` (the left leg nearest the front, from the body
to the foot), `LegL2_1` ...; `Tail_1` ...; `Head`, or with a neck `Head_1` ... of which the last is the skull; `Jaw`.
`node tools/recipe.js --bones my.json` prints where they all are.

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
triangles in all (8000).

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

A clip loops unless `"loop": false`. It is written as **`poses`** (at a time, what each bone does; between them it goes over smoothly, and never
further than what is written; what the first pose does not name is at rest then, and `"RightHand": "rest"` in a pose takes a bone, a hand or a foot back there) or as **`moves`** (for each bone, how it goes through the clip), or both. A value in `moves` is

- a number: it stays so. `[[0, 0], [0.3, 40], [0.7, 40]]`: times and values. A loop comes back to its beginning by itself: leave the 1 out.
- `{ "wave": 20, "times": 2, "at": 0.25, "mid": 5 }`: 20 to either side of 5, twice in the clip, the first peak at 0.25. For a chain also `"delay": 0.07`, from link to link.
- `"hit"` as a third entry of a key, or `"hit": true` in a pose: it arrives at full speed and stops dead. For blows, stamps, landings.

What a bone can do, in degrees from where it is at rest. **The arms hang at rest**, elbows a little bent, whatever the rest pose of the skeleton is.

| | |
|---|---|
| `lean`, `nod`, `swing` | **trunk, neck, head, jaw: forwards and down** (a jaw opens). Arms and legs: the hand or foot goes **forwards**: an arm at 90 points straight ahead, at 170 up. A tail or an ear that lies lengthwise: up |
| `side`, `tilt` | **outwards**, away from the middle, the same for left and right: an arm at 90 is held out level. Trunk and head: to its left |
| `turn`, `twist` | about its own length: to its left; an arm or leg: outwards |
| `bend` | closes an elbow or a knee, always the right way round |
| `point` | the bone points that way, whatever its parent does: `"up"`, `"forward"`, `"out+down"`, or `[x, y, z]`; `"rest"` lets go |
| `move` | `[x, y, z]` in metres from its place. On the hips it moves the whole body |
| `size` | `1.2`, or `[x, y, z]`: stretches and squashes |

**Feet** (`LeftFoot`, or `LegL1` for a creature) stay where they stand. `"step": [0, 0.1, 0.3]` puts one there from its place: 0.3 forwards, 0.1 up. To step, give the
place in the air a pose of its own between the two on the ground. If the hips go up further than the legs are long, it has jumped and the feet come along.
A leg whose own bones are turned (`LeftUpLeg` ...) follows those instead, and `"feet": "free"` lets all legs go with the hips: for flips.

**Hands**: `"LeftHand": { "reach": [0.2, 1.3, 0.4] }` goes to that place in the model's space; `["Head", 0, 0.1, 0.12]` to one that moves along with a bone; `"rest"` lets go.
`"elbow": "down+back"` is where the elbow points. An arm of a person of 1.75 reaches 0.53 from the shoulder.

**A gait of its own**, besides the walk that is made anyway: `"steps": { "stride": 1.2, "down": 0.45, "lift": 0.12, "order": { "LeftFoot": 0, "RightFoot": 0.5 } }`. Every foot is on the
ground for the share `down`, going back at one speed, so it does not slide when the game moves the character at `stride / seconds` metres a second. `"way": [1, 0, 0]` goes sideways.

`"RightArm": { "like": "LeftArm", "later": 0.5 }` does the same, mirrored, half a round later. `"trail": { "Scarf": { "delay": 0.1, "drag": 0.2, "stiff": 0.3 } }` changes how a chain
hangs in this clip, `"trail": false` stops it.

`"live": ["idle", "walk", "run", "jump"]` beside `clips` says which of the library's own motions go into the file (the first three if unsaid, `false` for none), `"manner"`: `"man"`, `"woman"`,
`"trained man"`, `"trained woman"`.

## What the report looks for

Bones that do not exist, on the wrong side or in a ring; shapes without a size; parts that float; bones that carry nothing; hands and feet that cannot
reach, and by how much; loops that do not close, or that jolt where they begin again; feet that slide or sink; skin that folds, is wrung or squeezed;
knees that bend forwards; anything that flips from one picture to the next. The same is done for any `.glb` with
`node tools/recipe.js --check any.glb`.

## What goes wrong most

- **A sum or a comment in the JSON.** Write 0.35, not 0.7/2.
- **`at` taken for a place in the model.** It is measured from the joint: the nose is `[0, 0.08, 0.1]` from `Head`, not at 1.62.
- **Everything the same thickness.** Limbs taper; a head is as deep as it is high; feet stick out to the front.
- **Only the arm moves.** In a blow or a throw the hips turn first, then the chest, then the arm; the other arm goes the other way; the weight goes onto one leg (`Hips` `move` a few
  centimetres). A person standing still still sways and breathes.
- **No wind-up.** Before a fast movement a slower one the other way (a third of the time), after it a little too far and back.
- **All keys at the same moment.** The head leads, the hand comes last: give them times of their own in `moves`.
- **A hand through the body.** Give the way round it a pose of its own.
- **Walking written by hand.** Leave it: it is made from the length of the legs.
