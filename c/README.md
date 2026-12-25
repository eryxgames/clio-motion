# CLIo Motion in C

C99, no dependencies but the maths library. One header (`clio_motion.h`) and six sources:
`clio_motion.c` (kernel), `clio_motion_ground.c` (ground step), `clio_motion_body.c` (upper
bodies, weapons, actions), `clio_motion_rig.c` (the skeleton of a pose) and two written by
`tools/spec.js`: `clio_motion_characters.c` (the built-in characters) and `clio_motion_rigs.c`
(their joints and parts). `clio_motion_internal.h` is shared between the sources and is not part of the
interface.

    make            # libclio_motion.a, then the tests against the JavaScript reference
    make test

Everything the JavaScript reference does is here: the numeric kernel (stage 1), the ground step
(stage 2), whole bodies on the ground (stage 3) for all twenty-five characters, and off the ground
(stage 4): swimming, flight, the ladder, the ledge, the ragdoll and riding; and the skeleton of a
pose for showing it (stage 5a, below).

    static double ground(double x, double z, void *user) { return 0.0; }

    const cm_character *ch = cm_character_find("soldier");
    cm_state S;
    cm_input in;
    cm_pose pose;
    int i;

    cm_state_init(&S, ch, ground, NULL);
    memset(&in, 0, sizeof in);
    in.speed = 1.4; in.armed = 1; in.fire = 1;
    in.has_aim = 3; in.aim[0] = 8; in.aim[1] = 1.4; in.aim[2] = 2;
    cm_step(&S, ch, &in, &CM_STYLE, ground, NULL, 1.0 / 60, &pose);
    /* pose.base: root, pitch, heading, legs.  pose.chest, head, gaze, arm[2], prop[] (the weapons,
       with grip points and muzzle), carry, grenade; for the others pose.body says which of back,
       front, neck, tail_pts, claw[], arms[], mantle, wing[], mount[] are filled.  World coordinates */
    for (i = 0; i < S.n_events; i++) { /* S.events[i].type: CM_EV_FIRE, CM_EV_LAND, CM_EV_THROW, ... */ }
    S.n_events = 0;

Off the ground, a call changes the mode and `cm_step` carries on: `cm_enter_fly` / `cm_leave_fly`
(the wasp, the dragon; `in.speed`, `in.steer`, `in.height`), `cm_enter_swim` / `cm_leave_swim` (the
octopus; `in.depth`, `in.ink`), `cm_enter_ladder` / `cm_leave_ladder` (a `cm_ladder` with a rung
function; `in.speed` climbs), `cm_grab_ledge` (then `in.climb` or `in.drop`), `cm_place`.
`cm_step_ground` gives the legs and hips alone.

The style (`cm_style`, `CM_STYLE` for the plain one): `bounce`, `stride`, `arm`, `lean`, `step` scale
those parts of the motion, `snap` is how sharply a foot is put down, and `still` (0 to 1, 0 in
`CM_STYLE`) takes the life out of a standing body: no shifting of weight, no breathing, no looking
about.

Knocked down: set `in.die` for one step (1: a blow from straight ahead; 2: with the push in
`in.die_impulse`, in the world). The body is handed to its ragdoll from wherever it is (walking,
in the air, in the water, on a ladder), a `CM_EV_DIE` event is given, and `cm_step` goes on
returning the falling, then lying, pose (`pose.down`). After at most six seconds it lies still and
a step costs almost nothing. `cm_stand` puts it back on its feet (a switch: there is no get-up
animation). The ragdoll works in the body's forward-up plane and each joint keeps its sideways
offset; for a full 3D ragdoll hand the skeleton to the engine's own.

Riding: `cm_mount_up(&rider, soldier, &mount, horse)` puts a biped on a body with a saddle (the
horse, the spider mech, the dragon; 0 if it cannot be ridden). Each frame step the mount first,
then the rider, both with `cm_step`. The rider keeps a pointer to the mount's state, so that state
must stay where it is until `cm_dismount`. `pose.riding` is set and `pose.reins` runs from each
hand to the bit or the neck strap until a weapon is drawn. To throw a rider, give him `in.die`.

    cm_state horse_s, rider_s; cm_pose horse_p, rider_p; cm_input horse_in = { 0 }, rider_in = { 0 };
    const cm_character *horse = cm_character_find("horse"), *soldier = cm_character_find("soldier");
    cm_state_init(&horse_s, horse, ground, NULL); cm_state_init(&rider_s, soldier, ground, NULL);
    cm_mount_up(&rider_s, soldier, &horse_s, horse);
    horse_in.speed = 9; rider_in.armed = 1;
    cm_step(&horse_s, horse, &horse_in, &CM_STYLE, ground, NULL, 1.0 / 60, &horse_p);
    cm_step(&rider_s, soldier, &rider_in, &CM_STYLE, ground, NULL, 1.0 / 60, &rider_p);

## Showing a pose: the skeleton, live

A pose is points in the world. A game showing a model, or drawing the parts in 2D, wants joints:
where each is and how it is turned.

    cm_skeleton sk;                               /* keep one for each character */
    cm_part parts[CM_MAX_PARTS];
    int order[CM_MAX_PARTS], n, i, j;
    double m[16];

    memset(&sk, 0, sizeof sk);                    /* once, before its first use */
    /* every frame, after cm_step: */
    cm_skeleton_step(ch, &pose, &sk);             /* sk.joint[j].o, .x, .y, .z; sk.rig->joints[j].name, .parent */

    /* 3D, a model built on templates/3d: the matrix for each bone */
    for (j = 0; j < sk.n; j++) cm_joint_move(&sk, j, m);        /* glTF axes, column after column: world = m * rest */

    /* 2D, or a stand-in in 3D: the parts the joints carry, back to front */
    n = cm_skeleton_parts(&sk, parts);
    cm_parts_order(parts, n, sk.heading, camera_yaw, order);
    for (i = 0; i < n; i++) {
      const cm_part *q = &parts[order[i]];
      /* a capsule from q->a to q->b of radius q->def->r (a ball if !q->def->has_b), colour q->def->color,
         shade q->level (0 dark to 4 light, -1: as it is); q->def->part names the picture of a drawn character */
    }

The joints are those of the character's rig file (`templates/3d/<name>.rig.json`), in the same
order and with the same names; `cm_rig_find("soldier_pistols")` and `sk.rig` give the rig as data
(joints with parents and the template pose, parts in their joints' frames). A soldier's rig
follows the kit in his hands. A joint's `y` runs along its bone and `x` to its side; a bone seen
exactly end on keeps the turn it had the frame before, which is why the skeleton is kept between
frames. Nothing else is kept in it.

`cm_joint_move` is in glTF's axes (+Y up, +Z forward, right-handed), which is what a model
exported from Blender is in. Unity and Unreal convert on import; the wrappers will carry that.

For a drawn character (parts as pictures, from a cutout's `pictures` and `sprites[i].rigPart`, or
your own atlas) `cm_part_place` says where a picture goes: project the part's two ends, give the
radius in pixels, and it returns the place, turn, scale and box, anchored at the joint and
stretched to the bone's end as `js/rig.js` does.

`examples/live2d_svg.c` is a complete program: a character walking over rolling ground and
knocked down, written as an SVG strip. `python/examples/live2d_svg.py` writes the same file,
byte for byte, for all twenty-five characters.

The parts carried rigidly by the joints are within a few hundredths of a percent of leg length of
where the reference's own drawing code puts them, on average. The exceptions are bodies that
squash: the octopus's mantle while it swims (up to 19%) and a body rolling as a ragdoll (a few
percent); the reference stretches those, a rigid part cannot. And a foot drawn as one picture:
the reference aims it from the heel at the toe tip, so it tilts by up to 8 degrees as the toes
bend at push-off; carried by the foot joint it stays straight.

## For other languages: the shared library

    make shared          # build/libclio_motion.so (.dylib on a Mac); on Windows: build.bat, from a Developer Command Prompt

The shared library exports one small interface and nothing else: a body behind calls that take
and give plain numbers, for a program that loads the library at run time - Python's ctypes, C#'s
P/Invoke, an engine's extension. `clio_motion.h` lists it under "for other languages".

    void *b = malloc(cm_body_size());
    double in[CM_NIN] = { 0 }, joints[12 * CM_MAX_JOINTS];
    cm_body_init(b, "hyena", NULL);                 /* a character by name; a style, or NULL */
    in[0] = 1.4; in[3] = 1; in[4] = 0.5;            /* speed; a heading is given; the heading */
    cm_body_step(b, in, 1.0 / 60);                  /* in: the inputs as 82 numbers; NULL: the same as last step */
    n = cm_body_joints(b, joints);                  /* twelve numbers a joint: place, x, y, z axes */

Besides: the ground (flat, a sum of waves, or a grid of heights), `cm_body_place`, the calls that
change mode (dive in, take off, a ladder, a ledge, stand up), riding (`cm_body_mount`), where the
body is and what it is doing (`cm_body_state`), its events as counts (`cm_body_events`), each
joint's move from the template pose (`cm_body_moves`), a stand-in model's corners
(`cm_body_points`) and a skinned model's (`cm_body_skin`), both through a frame of your own
axes if wanted. The 82 numbers are listed at `cm_input_from_numbers`: they are the order the
recorded runs keep the inputs in.

`test_api.c` (part of `make test`) uses every call on every character. `python/tests/test_native.py`
plays all 199 recorded runs through the library from Python and gets the reference's skeletons,
events and modes. On Linux the library asks for the maths functions as the oldest C library
has them, so one built on a new system loads on an old one.

Since 0.32 the skeleton can be had from the library alone, with no rig file: `cm_body_joint_name(b, j)` and
`cm_body_joint_parent(b, j)` for the rig the pose is on now, `cm_body_rest(b, out)` for the joints in the template pose
(twelve numbers each), and `cm_body_capsules(b, out)` for the stand-in model's solid parts (nine numbers each: joint,
two ends in glTF's axes, radius, colour). A part moved by its joint's move (`cm_body_moves`) is where the pose has it:
a model to look at, or collision shapes for an engine's cloth. `engines/` has what is built on this for Unity and Godot.

Since 0.40 what is carried weighs something, people have manners, and breaks in a movement are eased.

    st.weight = 1; st.ease = 1;                           /* cm_style: how much weight is felt, how much is smoothed */
    cm_set_manner(&S, cm_manner_of(3), 1.0);              /* 1 man, 2 woman, 3 trained man, 4 trained woman; or a cm_manner of your own */
    cm_give_ease(&S, malloc(cm_ease_size()));             /* room for the easing, 30 KB; without it ease does nothing */
    cm_character own = *ch; cm_held held[11] = { 0 }; cm_thing_plain(0, &held[0]); held[0].len = 0.72; held[0].mass = 4.9; own.held = held;     /* a rifle of its own */

Through the flat interface: `cm_body_weight(b, felt, mass, back, armour)`, `cm_body_manner(b, which, much, own16)`,
`cm_body_ease(b, amount)` (a body has the room for it), `cm_body_low(b, amount)`, `cm_body_parcel(b, kg)`, and `cm_body_thing(b, kind, v26)`
with `cm_body_thing_now` for a thing's twenty-six numbers. `cm_input_from_numbers_n` reads 100 numbers. There is one more file to
compile: `clio_motion_ease.c`.

Since 0.42 a rifle or a shotgun is held in the hollow of the shoulder and looked along. `cm_held` has `butt`, `eye`, `near_` and `each` for it;
through the flat interface `cm_body_thing_hold(b, kind, v4)` after `cm_body_thing`, and `cm_body_head(b, v7)` for a model of your own. What is in the
hands, how far back the pump is and whether the other hand has a round: `cm_body_props(b, out, n)`, fourteen numbers each. The event
`CM_EV_PUMP` is the 42nd; an array for counts needs `CM_NEV` places.

Since 0.43 a blow with a blade has a pace and may be gone on from (`cm_input.swing_pace`, `swing_go`; `cm_body_blows(b, pace, go)` for all that
follow), there is a fourth, `CM_SWING_BACKHAND`, and they take longer than before: see `js/README.md`. A gun may have several barrels: `cm_held` has
`bores`, `n_bores` and `salvo`, through the flat interface `cm_body_thing_bores(b, kind, n, places, salvo)`. `cm_muzzles`, or `cm_body_muzzles(b, i, all, out)`, says where the
shots come out: put the flash there. The event `CM_EV_FIRE` has the number of the barrel in `kind`. `cm_input_from_numbers_n` reads 102 numbers.

Since 0.44 a blow goes at a target (`has_swing_target`, `swing_target`), what is `near_` stops the blade, and `has_parry` with `parry_at`, `parry_dir` and `parry_blade` wards one off:

    cm_rod r[CM_MAX_RODS]; cm_event *e;                   /* A strikes at B */
    a.near_ = r; a.n_near = cm_shapes(chB, &poseB, 1, r);
    b.has_parry = b.has_parry_blade = cm_coming(&A, b.parry_at, b.parry_dir, b.parry_blade) > 0;
    /* after A's step: CM_EV_MET has part (CM_ROD_SHIELD ...), gun (who), pos, vel (the way it went), speed, hard (its push, N s), over (how much that gives way) */
    b.has_hit = 1; b.hit[0] = 0.085 * e->hard * e->vel[0]; /* ... */ b.hit_on = 1;      /* on 1 the shield, 2 the sword, 3 the body */

The flat interface has the same: `cm_body_strike_at(b, at)`, `cm_body_near_body(b, other, who)` before every step or `cm_body_near(b, n, rods)` for posts and walls, `cm_body_met(b, out12)`,
`cm_body_coming(b, out9)`, `cm_body_parry(b, coming9, by)`, `cm_body_hit_on(b, on)`. `CM_EV_MET` is the 43rd event. `cm_input_from_numbers_n` reads 120 numbers.

Since 0.45 there are a longsword and a katana (`CM_KIT_LONGSWORD`, `CM_KIT_KATANA`), held with both hands. `cm_input.stance` (`CM_STANCE_HIGH` ...; `cm_body_stance(b, stance)`) says how between blows,
`CM_SWING_RISE` is a blow from below, and `CM_SWING_DRAW`, given together with `armed`, a katana's cut out of the scabbard. Swords are drawn and put away in their own time: `S.draw_q` (`cm_body_drawn(b)`), the event `CM_EV_SCABBARD` with
`way` 0 to 3, and `P.sheath` when `P.has_sheath` (`cm_body_scabbard(b, out14)`). `cm_reach_of(ch, kit)`, or `cm_body_reach_of(b, kit)`, is how far from him a slash lands. `CM_NEV` is 44, `cm_input_from_numbers_n` reads 121 numbers, and
an array of things of your own (`ch.held`) needs `CM_PROPS` places: it had eleven, and has thirteen.

Since 0.46 there are tools (`clio_motion_tools.c`: add it to your build), for everybody: `CM_KIT_HAMMER`, `CM_KIT_AXE`, `CM_KIT_PICKAXE`, `CM_KIT_SHOVEL`.

    double at[3] = { 3, 0.72, 0 }, stand[3];              /* a log on a block */
    cm_work_from(ch, CM_KIT_AXE, at, 0, -1, 0, 0, stand); /* where to stand for it: x, z, the heading */
    cm_place(&S, ch, terrain, user, stand[0], stand[1], stand[2]);
    in.kit = CM_KIT_AXE; in.armed = 1;
    in.work = 2; memcpy(in.work_at, at, sizeof at);       /* 1: at something before him (cm_work_spot); work_has_into, work_into: which way the tool goes into it */
    /* CM_EV_WORK: kind (CM_WORK_HIT ...), gun (the tool), hand (how manieth), pos, vel (which way), speed, hard (what weighs that much, kg); a throw: vel, point, last */

Through the flat interface: `cm_body_work(b, nineteen)` (or `NULL`), `cm_body_work_spot`, `cm_body_work_from`, `cm_body_worked(b, out15)`; `cm_body_stance(b, CM_STANCE_SHOULDER)` carries a tool on the shoulder. `CM_NEV` is 45,
`cm_input_from_numbers_n` reads 140 numbers, and an array of things of your own (`ch.held`) needs `CM_PROPS` places: it had thirteen, and has seventeen.

Since 0.39 people fall, get up, trip and slip, and wear wings (`clio_motion_falls.c`, `clio_motion_wings.c`). It takes room beside
the state, which you give and which stays where it is; a body without it is as it was.

    cm_give_falls(&S, malloc(cm_falls_size()));           /* about 130 KB; through the flat interface cm_body_give_falls */
    cm_knock k; cm_knock_init(&k); k.push[0] = 260; k.up = 0.6;
    cm_knock_down(&S, ch, &k, terrain, user);             /* and cm_step as ever: S.mode CM_MODE_FALL, CM_MODE_RISE, then CM_MODE_GROUND */
    cm_set_things(&S, boxes, n); cm_set_friction(&S, hold, user); cm_set_minds(&S, &minds);

A model that is thicker than the stand-in gets a copy of its character with `bulk` (from `cm_bulk_fit`) and `hull` (points of its
surface; `cm_hull_of` gives the stand-in's). Wings: `cm_give_wings`, `cm_wear_wings`, `cm_take_off`, `cm_land`, and `cm_dress` after
each step for the corners. Through the flat interface all of it is listed at the end of `clio_motion.h`. Twelve new events (`CM_NEV`
is 41); `cm_pose` tells more of a body that lies or flies (`has_ways`: `hu`, `cu`) and may hold up to four things. A step takes
about 80 microseconds while somebody falls, 10 while he gets up, 55 with feathered wings to lay.
`test_falls.c` plays the 20 recorded runs of `spec/falls` (`tools/falls.js`).

Since 0.33 people walk and run as people do. `cm_style.life` (0 to 1) and `cm_set_seed(&S, n)` make them alive and
somebody in particular; `cm_input.has_look` and `look` give a point to look at. Through the flat interface:
`cm_body_life(b, amount, seed)` and `cm_body_look(b, at)` (NULL lets go). In `cm_pose`, `look` is where the eyes go and
`hside` the head's own right-hand side (`has_look`: they are filled). `cm_body_init` still takes seven style numbers.
`cm_style`, `cm_input`, `cm_pose` and `cm_state` have grown: compile against the new header.
`cm_input_from_numbers_n` reads 98 numbers.

Since 0.31 there is water, and there are bodies with no legs (a fish, a shark, an eel; a snake, a worm; a blob),
which `cm_step` steps like any other. `cm_set_water(&S, fn, user)` gives the surface (the function answers its
height at a place, or `CM_NO_WATER`); through the flat interface `cm_body_water(b, 1, level)` sets a level
surface, `cm_body_dive(b, metres)` takes a swimmer under and `cm_body_dart(b)` makes a fish dart. New in
`cm_input`: `dive`, `dart`; in `cm_pose`: `spine`, `radii`, `roll`, `tongue`, `fins`, `mouth`, `blob_pts`,
`blob_r`, `blob_size`, `eyes` (which are filled says `body`: `CM_BODY_FISH`, `CM_BODY_WORM`, `CM_BODY_BLOB`);
events `CM_EV_SPLASH` and `CM_EV_DART` (`CM_NEV` is 29). `cm_input_from_numbers_n` reads 94 numbers.

Since 0.30 a body also takes small things in one hand and falls off edges. `cm_body_take(b, at, hand, item)`
and `cm_body_put(b, at)` ask for the next step (in `cm_input`: `take`, `take_at`, `take_hand`, `take_item`,
`place`, `place_at`); `cm_body_item` says what is in the hand. The events `CM_EV_TAKE`, `CM_EV_PLACE`,
`CM_EV_FALL`, `CM_EV_BUMP` and `CM_EV_IMPACT` are counted by `cm_body_events_n(b, out, CM_NEV)`; in `cm_step`'s
own events a bump carries the top edge of the face (`x`, `y`, `z`), `over` and `speed`, and an impact `speed`,
`drop` and `hard`. `cm_body_step` still reads `CM_NIN` (82) numbers and `cm_body_events` still writes 22 counts,
so a program built against 0.29 runs with this library unchanged; `cm_input_from_numbers_n` reads the 92 the
recorded runs now keep.

## Size and speed

No allocation: the state is one struct of about 24 KB (it keeps the last pose and the ragdoll), the
pose about 5.5 KB. Whole steps a second
on one core: about 490,000 for the soldier, 240,000 for the hyena, 170,000 for the scorpion,
140,000 for the dragon, 80,000 for the octopus; in the air 240,000 for the wasp and 130,000 for
the dragon; 70,000 for the octopus swimming; falling as a ragdoll about 100,000 for the soldier
and 180,000 for the horse; a galloping horse and its rider together about 140,000 pairs. The
skeleton (5.4 KB) with its parts, their order and every joint's matrix: about 630,000 a second
for the soldier, 380,000 for the scorpion, 280,000 for the octopus.

The Makefile turns fused multiply-add off (`-ffp-contract=off`) so that every platform rounds the
way the JavaScript reference does. The kernel agrees with the reference to the last bit or two
on 1,142 recorded cases; the ground step and the whole-body step reproduce 28 and 88 recorded runs
to the ten digits they are recorded with, and the skeleton 1,192 recorded poses (they also do with fused multiply-add on, on the machine
they were tried on). The whole-body test, with the skeleton, also runs clean under the address and undefined-behaviour
sanitizers and under valgrind, and gives the same result built with clang.

Next: the Unity, Godot and Unreal wrappers sit on top of this.
