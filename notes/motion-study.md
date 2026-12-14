# A study of the motion: what is measured, what it rests on, what could be compared

Notes towards a write-up. The library makes motion by rule: no clip is recorded from a person or an animal, and
none is learnt. That is a claim that can be examined in three ways, and this note keeps what each needs: what the
library measures about itself (and what that has found), the relations from biomechanics its rules lean on, and the
recorded data a comparison could use. Then: how many bodies can be stepped at once, what the snake, the worm and the blob are made of, and what it took
to keep limbs from passing through limbs.

The library itself is cited by the DOI for all its versions, [10.5281/zenodo.25193046](https://doi.org/10.5281/zenodo.25193046)
(Daniel Sandner, ORCID [0000-0002-1041-814X](https://orcid.org/0000-0002-1041-814X)).

Papers are linked by DOI; every DOI below was resolved and its title, first author and year compared with the
paper meant. None of them has been read in full for this note - they are marked so - and what is said of each is
no more than its title and standing in the field support. Before any of it goes into a paper, each one the argument
hangs on has to be read.

## 1. What the library measures about itself

The bench's course (0.30) reads these off the poses as they are drawn; `js/test/fall_test.js` and
`js/test/take_test.js` assert them.

| Quantity | How it is measured | 0.29 | 0.30 |
|---|---|---|---|
| Height of a soldier's jump at 30 / 60 / 120 / 240 steps a second (should be 0.414 m) | highest hips minus standing hips | 0.278 / 0.442 / 0.427 / 0.430 m | 0.4135 / 0.4139 / 0.4140 / 0.4140 m |
| Hips off the parabola in the air | largest difference from the arc through the take-off state | 71 / 46 / 24 / 12 mm | below 1e-14 m |
| Jolt at the hips, running at 5 m/s | largest second difference of hip height at 120 Hz, in g | 22 g at every footfall | 8.5 g |
| The same, stepping down 0.3 m at a walk | | 60 g | 2.7 g |
| The same, landing from a standing jump | | 40 g | below 16 g (now largest where the crouch begins) |
| The same, a horse brought from a stand to 6 m/s | | 75 g | 38 g (at the changes of gait) |
| Planted feet moving | how far a foot's contact point moves while it is down | 0 (to rounding) | 0 (to rounding) |
| Hand to thing when it is taken | distance at the `take` event | - | 0 to 0.1 m (0.1 m is the limit for "got there") |

What was found, in the order it was found:

1. The hips dropped the moment a foot touched down ahead of where the leg could reach: the limit that keeps a
   planted foot from sliding was applied in one step. It is now let in over the second half of the swing.
2. The step in which a jump lands was moved twice, once through the air and once by the landing spring.
3. A jump's height depended on the length of the step, by a third at 30 Hz, because the take-off speed was read
   off a coarse push and the arc was integrated one-sidedly. Both are exact now.
4. Still there, and known: a step in hip velocity at take-off from a run (about 1 m/s: the legs are at full
   stretch while the hips are still pushed up), changes of gait in four-legged bodies, and a 14 g jolt stepping
   up onto a ledge.

The second difference of a pose at the frame rate is a harsh measure - it turns any kink into a spike - and that is
its use: it found three defects that had passed every test that looked at positions.

## 2. What the rules lean on

- Gait from speed and leg length. The change from walk to run, and the stride for a speed, are taken from the
  Froude number v²/(g L): animals of different size move alike at the same Froude number
  ([Alexander 1983](https://doi.org/10.1111/j.1469-7998.1983.tb04266.x) (not read in full);
  [Alexander 1989](https://doi.org/10.1152/physrev.1989.69.4.1199) (not read in full)). Stride against speed and
  stature in people: [Grieve 1966](https://doi.org/10.1080/00140136608964399) (not read in full). Why there is a
  preferred speed within each gait: [Hoyt 1981](https://doi.org/10.1038/292239a0) (not read in full). The two
  mechanisms of saving energy, the pendulum of the walk and the spring of the run:
  [Cavagna 1977](https://doi.org/10.1152/ajpregu.1977.233.5.r243) (not read in full);
  [Minetti 1997](https://doi.org/10.1006/jtbi.1997.0407) (not read in full).
- Which foot when. The footfall diagrams of four-legged gaits by duty factor and phase:
  [Hildebrand 1965](https://doi.org/10.1126/science.150.3697.701) (not read in full);
  [Hildebrand 1989](https://doi.org/10.2307/1311182) (not read in full).
- Bending down. 0.30 chooses between bending the back and bending the knees by a cost, with the back the cheaper.
  That people lifting something light mostly do neither purely is the subject of
  [Burgess-Limerick 2003](https://doi.org/10.1016/s0169-8141(02)00190-7) (not read in full); the two weights in
  `reachFor` (knees 1.0, back 0.6, each growing with the bend) are set by eye and are the first thing a comparison
  with recorded reaching should replace.
- The lineage in animation: motion by rule and noise, [Perlin 1995](https://doi.org/10.1109/2945.468392) (not read
  in full); legged motion by control, [Raibert 1991](https://doi.org/10.1145/127719.122755) (not read in full);
  feet that must not slide, [Kovar 2002](https://doi.org/10.1145/545261.545277) (not read in full). The other
  road, motion learnt from capture: [Holden 2017](https://doi.org/10.1145/3072959.3073663) (not read in full),
  four legs in [Zhang 2018](https://doi.org/10.1145/3197517.3201366) (not read in full), reaching and sitting in a
  scene in [Starke 2019](https://doi.org/10.1145/3355089.3356505) (not read in full).

"Movement evolution" as a thread for the paper: the same few relations (Froude number, duty factor, phase between
legs, cost of transport) hold from an insect to a horse, and the library already runs twenty-five bodies on one set of
rules with their numbers changed. A table of where each body's gait changes and what its stride is at equal Froude
number, set beside the published curves, would be the plainest evidence that the rules are the right kind.

## 3. Data a comparison could use

A comparison need not be in the first paper; these are where it would come from.

| Data | What it holds | Terms, as far as found |
|---|---|---|
| AMASS ([Mahmood 2019](https://doi.org/10.1109/iccv.2019.00554), not read in full) | many optical capture sets of people brought to one body model | its own licence, per set: to be read before use |
| LAFAN1 ([Harvey 2020](https://doi.org/10.1145/3386569.3392480), not read in full) | about half a million frames of lively motion: fast locomotion, crawling, dancing | published with the paper: to be read |
| 100STYLE ([Mason 2022](https://doi.org/10.1145/3522618), not read in full) | over four million frames of locomotion in a hundred styles | public download: to be read |
| Human3.6M ([Ionescu 2014](https://doi.org/10.1109/tpami.2013.248), not read in full) | joint paths of people in everyday actions | to be read |
| CMU Graphics Lab motion capture | a long-standing free set (not looked into here for what it holds) | to be read |
| Dog capture of [Zhang 2018](https://doi.org/10.1145/3197517.3201366) (not read in full) | a dog's gaits | a later data set that reuses it lists it as CC BY-NC 4.0 |
| Vienna Horse Data Collection | horses and other four-legged animals, by kind of motion | open to everyone (its page); the same later set lists it as CC BY-SA 4.0 |
| PFERD ([Li 2024](https://doi.org/10.1038/s41597-024-03312-1), not read in full) | horses with over a hundred markers and ten cameras | open data paper |

What can be compared without retargeting a skeleton: stride length and step rate against speed, duty factor, the
phase between legs, the hips' vertical travel and its timing in the stride, the height of the hips when something
is taken from a given height, the time a reach takes. Each is a few numbers per clip, and the library already
prints most of them. Comparing joint angles frame by frame would need the capture's skeleton mapped onto the
library's, and would test the mapping as much as the motion.

Coverage: the papers were looked up, not read; the terms of each data set were taken from search results and
from one later data set's listing, not from the sets' own licence pages, and have to be read there before any
data is used. No search was made for capture of reaching to different heights, which is the comparison 0.30 most
needs.

## 4. Many bodies at once

Measured here, once, on one core of a 2.1 GHz Xeon (`cm_body_step` in C, bodies of eight kinds at mixed speeds,
240 steps each, 1000 bodies):

| | microseconds a body a step | bodies at 60 Hz on that core |
|---|---|---|
| step | 3.1 | about 5,400 |
| step and its skeleton | 4.2 | about 3,900 |
| the same step in Python (a walking hyena) | about 150 | about 110 |

A body's state is 37 kB. So in C the stepping is not what limits a crowd of hundreds: memory touched per body, the
skeleton and above all the drawing are. In Python it is the stepping. These are single timings on a shared
machine: the order of magnitude is the finding, not the digits.

What there is to try, cheapest first, and what each costs in fidelity:

1. Step far bodies less often, and draw them between steps by blending the last two poses (`blendPose` exists).
   Feet stay planted only at the steps themselves.
2. Share a stride. Bodies of one kind at one speed and gait differ only in where they are, which way they face
   and where in the stride they are. One simulated stride, sampled at each body's own phase and placed at each
   body, is instancing of the motion; variation comes back cheaply as a phase offset, a scale, a style (the six
   style numbers) and a small set of pre-stepped variants. This is what a baked clip is - the library bakes 697 -
   with the difference that the stride can be re-stepped when the ground or the speed changes. What is lost:
   feet on uneven ground, reactions. What the literature says of how many variants a crowd needs before copies
   are noticed: [McDonnell 2008](https://doi.org/10.1145/1360612.1360625) (not read in full).
3. Levels of detail by distance: whole step near, shared stride in the middle distance, a picture far away
   ([Tecchia 2002](https://doi.org/10.1109/38.988745) (not read in full);
   [Dobbyn 2005](https://doi.org/10.1145/1186822.1073290) (not read in full)). A body is promoted to a whole
   step the moment something happens to it (a hit, a fall, a thing to take).
4. Lay the states out for the processor: a body's 37 kB is mostly cold (the ragdoll, the tail and arm chains, the
   last pose). Splitting hot from cold, and stepping bodies of one kind together, is the one change here that
   costs nothing in fidelity.
5. Where bodies go is a separate layer above the motion (see `groups-and-vehicles.md`):
   [Reynolds 1987](https://doi.org/10.1145/37402.37406) (not read in full),
   [Helbing 1995](https://doi.org/10.1103/physreve.51.4282) (not read in full),
   [van den Berg 2008](https://doi.org/10.1109/robot.2008.4543489) (not read in full).

A first measurement of the second (JavaScript reference, one core, 400 bodies at 0.9 to 1.1 of a walking pace, one
run, so the order of magnitude and no more): a shared stride is one body stepped whole, its poses over a stride kept
(32 of them), and every other body drawn from those at its own place in the stride - a place that moves on by the
ground it covers over the stride's length, not by the clock, so that its planted feet stay put whatever its speed.

| | whole step | shared, poses as objects, blended | shared, not blended | shared, poses as plain numbers, blended |
|---|---|---|---|---|
| person | 15 us | 13 us | 3 us | 0.34 us (45 times) |
| soldier | 27 us | 20 us | 4 us | 0.29 us (95 times) |
| hyena | 28 us | 25 us | 7 us | 0.43 us (65 times) |
| spider | 27 us | 22 us | 6 us | 0.37 us (73 times) |

Two things it shows. Sharing a stride pays only when a pose is a flat row of numbers: blending two nested poses
costs as much as stepping the body. And without blending the planted feet jump by some 20 mm a step of time;
blended, they move 1 mm on average and up to 31 mm at the moments a foot is set down or lifted (the kept poses do
not say exactly when). A kept stride is 20 to 27 kB; a body drawn from it needs a place, a heading, a speed and
where it is in the stride.

Since 0.31 the bench has this as a screen ("Many at once"): 25, 100 or 400 more of the body on stage, stepped
whole or drawn from one shared stride kept as plain numbers at 24 moments, with the stepping, the making of
drawable parts and the drawing timed live. In headless Chrome on a two-core machine, a hundred people: stepped whole,
12 to 14 µs a body for the step and about 9.5 µs for its parts; from the shared stride, under 0.1 µs and 2.5 to
4.3 µs. Drawing them takes 3 to 4 ms a frame either way, and about 12 ms for four hundred. So in the browser the
drawing, not the motion, is what limits a crowd, and sharing the stride removes the stepping and halves the
rest. (One run each; a browser's clock is coarse.)

The study: for each of 1 to 4, bodies per millisecond against an error that can be stated - foot slide, the hips'
jolt, and how often a viewer-facing rule is broken (a foot in the ground, two bodies in one place) - on the same
crowd walking the same course.

## 5. A snake, a worm and a blob (in the library since 0.31)

What section 4 of the plan asked for is built; this is what each is made of and what was measured (all in
`js/test/soft_test.js`, a single run each).

- **A snake** lies along the path its head has taken, in bends whose offset to the side depends only on how far
  along the path a point is, not on when. So the bends stay where they are on the ground and every part follows
  the part ahead, which is how a snake's sideways wave is described
  ([Gray 1946](https://doi.org/10.1242/jeb.23.2.101) (not read in full);
  [Hu 2009](https://doi.org/10.1073/pnas.0812533106) (not read in full)). Measured over 7.5 s, straight and
  through a turn: the body slides along its own length at 1.21 m/s and sideways at 0.07 m/s (6 %); its links keep
  their length to the last digit. It is a path follower, not a friction model: nothing in it says why a snake
  goes forward, only that it does so without slipping sideways.
- **A worm** goes by a wave of shortening that runs back along it. A link's length is 1 + a sin(wave); the links
  that are shortest stand still on the ground, so the speed is a x wavelength x waves a second, and a link's
  radius goes with one over the root of its length, keeping its volume
  ([Quillin 1999](https://doi.org/10.1242/jeb.202.6.661) (not read in full)). Measured at 0.3 m/s: 1.67 waves a
  second each carrying it 18 cm; the thickest link moves at 8 mm/s while the thin ones reach 0.60 m/s; a link's
  volume stays within 3.3 %.
- **A blob** is fourteen points (the six ends of the axes and the eight corners between them), each drawn by a
  spring to its place in the body's own shape. The shape is turned by what the body is doing (it rolls as fast as
  the ground goes by), not found by fitting, and it may be squashed or stretched as a whole by the best linear fit
  to where the points are, scaled to keep its volume and limited in how far it may go
  ([Müller 2005](https://doi.org/10.1145/1073204.1073216) (not read in full), whose method this takes the linear
  part of; the rotation is given, not extracted, so no decomposition is needed and the three languages agree).
  Measured: at rest it sags to 87 % of its height and 106 % of its width; asked for 1.5 m/s it rolls at 1.50; a hop
  asked to be 0.72 m is 0.73, 0.72 and 0.72 m at 30, 60 and 120 steps a second; a landing flattens it to 62 %.
- **A fish** swims by its body's wave ([Tu 1994](https://doi.org/10.1145/192161.192170) (not read in full), for
  the idea of a simulated fish; the beat and the Strouhal number are in section 2).

Position-based constraints ([Müller 2007](https://doi.org/10.1016/j.jvcir.2007.01.005) (not read in full)) were
not needed for any of these.

## 6. Limbs that pass through limbs

A rule-made gait puts each foot where its own leg wants it. Nothing in that keeps two legs apart, and in a side
view nobody sees it. Checked in three dimensions (0.31; `js/test/cross_test.js`: every legged body, eleven kinds
of run, the rig's own capsules tested pair by pair), limbs passed through limbs in most bodies: neighbouring legs
of the scorpion and the octopus at every stride, hind through fore legs of the four-legged animals at a trot and
a gallop, a person's legs in a side step and a tight turn, hands through hips.

What removed it is in the changelog. Two of the rules are known from animals:

- a body with many legs steps no further than the room between neighbouring feet, and goes faster by stepping
  more often. Rules of this kind - a leg's step is placed with regard to the leg in front, and neighbours are
  kept from swinging together - are how the coordination of insect legs is described
  ([Cruse 1990](https://doi.org/10.1016/0166-2236(90)90057-H) (not read in full)). The library's rule is cruder:
  a limit on the stride and a clearance at the target, not coupling between the legs' rhythms;
- an animal on four legs puts its hind feet down outside its fore feet when the stride is long enough for them
  to overlap.

After the change no limb passes through another in any run (centre lines nearer than a quarter of the two
radii). What still touches: a thigh and the other leg's shin in a tight turn (44 mm on the heaviest build), a
galloping horse's hind thigh and fore shin (57 mm), and soft or attached parts (a tail against the rump, a knee
against a raptor's chest). The cost: the scorpion and the octopus take shorter steps than the rule from leg length alone
gave, and their top speeds were lowered (to 2.4 and 1.0 m/s) to keep the step rate believable.

A paper could state this as a property and measure it across bodies: depth and frequency of self-contact per
gait, before and after each rule.
