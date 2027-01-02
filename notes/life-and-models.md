# People that look alive, and models from elsewhere

Two questions, looked into before anything was built (December 2026): why the running people looked mechanical in
three dimensions, and what it takes to move a model that comes from somewhere else, from Meshy for one.
Papers marked "(not read in full)" were seen as an abstract or a record only.

## 1. Why the runner looked wrong

The first guess was that irregularity was missing. It was, but measuring the old runner's joints showed a larger
fault underneath: the regular motion itself was not a person's. Side by side at 3.5 m/s:

| | before | now | people |
|---|---|---|---|
| stride | 2.74 m | 2.49 m | 2.46 m [1] |
| strides a minute | 77 | 84 | 86 [1] |
| thigh, back to front | -36 to 75° | -24 to 46° | the hip bends to 53° and straightens to -8°, from a pelvis that itself tips forward [1] |
| knee, most bent | 120° | 114° | 109° (one person in three beyond 10° either way) [1] |
| hips turn (left and right together) | none | 14° | 16 to 21° [3] (not read in full) |
| shoulders turn | 6° | 30° | 24° [2] to 45° [3] (not read in full) |
| head turns | with the shoulders | 5° | 6° [2] |
| feet apart | 20 cm | 12 cm | 9 cm [1] |
| elbows | 83 to 100° | 87 to 112°, most bent behind | the same |
| foot in the air | level | toes down behind, up before landing | as now |

Noise laid over the old motion would have been a nervous machine. So the order of work was: first the average
person, checked against published numbers (`js/test/human_test.js` keeps them), then what differs from step to step
and from person to person.

A second fault only shows in turns: feet on the ground swivelled with the body. A planted foot now keeps its
direction until it is lifted.

**A third fault: the legs of the walker.** Making a slow-motion film showed it. Compared with the averages of two gait
laboratories [15], through the whole stride at 1.3 m/s:

| | before (0.33) | now (0.34) | people [15] |
|---|---|---|---|
| knee as the heel lands (first 2 %) | 32° | 12° | 8° |
| knee with the body well over the foot (40 %) | 18° | 10° | 6° |
| knee shortly before the next landing (93 %) | 60° | 16° | 8° |
| thigh, most forward | 47° | 28° | 25° |
| knee, all through the stride: how far from people's (root mean square) | 21° | 6° | they differ by 6 to 7° from one another |
| the knee's sharpest change of speed | 77 g, as the foot leaves the ground | 27 g | |

The old walker carried the hips 2 to 3 cm too low, let them sink early for a foot still in the air, and so crept on bent
legs and lifted the foot high before landing. At lift-off the foot stood still for one step of the calculation and then
jumped. Now the hips are as high as the leg allows over the planted foot, the heel eases up from mid-step on and the foot
then goes over its toes, and the swing takes over with the speed the foot has. People at ease also stand on nearly
straight legs with the ankles under the hips. The runner's leg was changed only where it leaves the ground: no curve
through a whole running stride was at hand to compare with.

## 2. What differs from one step to the next, and from one person to the next

- **Steps.** People's strides differ from one another by some 2 to 3 % of their length (so the studies seen, in
  abstract), and the differences are not independent: a long stride tends to be followed by another. `st.life` = 1 gives 2.1 % walking and 2.0 % running,
  each step's difference leaning on the last one's.
- **How much noise.** Bodenheimer, Shleyfman and Hodgins added noise to a simulated runner's arms and asked people
  which looked most natural: some was preferred to none, at roughly 15 to 17 % of the largest joint's movement [4].
  They put the peaks at the ends of each swing, so that the noise changes how far an arm goes and not how smoothly
  it goes there. The arms' share here is 16 %, drawn once a step.
- **Looking about.** Walkers look several steps ahead on easy ground and nearer on hard ground; when exploring, one
  look lasts about two seconds; the eyes move first and the head follows 200 to 300 ms later [5]. Before a turn, eyes
  and head line up with the new way before the feet do [6] (not read in full). Here: the eyes jump, the head follows
  by a spring and only part of the way, a turn is looked into by about 14°, and faster movers look aside less.
- **Standing.** Weight rests on one leg, then on the other, with the free side of the pelvis let down.
- **Whose ways.** `setSeed(S, n)` gives thirteen habits: length of step, how the arms are carried and how unlike one
  another they are, how upright, how much the shoulders turn, how curious. The same number is the same person in every
  language. Clips take a seed too, and still loop: habits are the same in every stride, only `life` is not.

What was left out, and could follow: gait that changes with mood or tiredness, a limp, talking with the hands,
steps that react to a neighbour.

## 3. Models from elsewhere

**What Meshy gives.** From its documentation: a generated person can be rigged there, best from a T or A pose. The
rigged model comes as FBX or GLB, with a walking and a running clip. A skeleton template can be chosen, Mixamo's names being
the default. Fingers are an option of the programming interface. Models above 300,000 faces have to be remeshed before rigging. There is
a dog-like quadruped rig, and a "smart rig" for other shapes, in beta. Bones come named as Mixamo's
(`mixamorig:LeftForeArm`) or plainly (`LeftForeArm`, `Spine01`, `neck`, `headfront`).

**Skeletons for models that have none.** Open research models now make a skeleton and weights for almost any shape:
UniRig (2025, MIT licence), MagicArticulate (2025, Apache 2.0) and Puppeteer (2025, Apache 2.0). They need a graphics card
and are programs of their own, so they are something to run before this library and not a part of it. Without one:
Meshy's or Mixamo's own rigging, or Blender's automatic weights on the armature in `templates/3d`.

**Two ways to move it.** The usual way is retargeting: play the motion of body A on body B, then mend what no
longer fits, which is above all the feet (they slide) and the hands (they miss). There is no body A here: the motion
is worked out for whatever body it is given. So the model is *measured* instead, and a character is made with its
thighs, shins, feet, hips, back and arms. Then the bones are given that character's pose:

| | what is done |
|---|---|
| Which bone is which | by name, as Mixamo, Meshy, Unreal, VRM, Rigify, Biped and others write them; if that fails, by where the bones are (the lowest ends are feet, the widest are hands) |
| Rest pose | from the nodes, or from the skin's own matrices when the file stands in the middle of a clip; T pose or A pose; any axes and units |
| Size | legs are brought to one length. A giant is the same motion slowed by the square root of its size |
| Legs | exact: ankles land where the motion has them (within 0.5 mm on the models tried) |
| Back | the turn between hips and shoulders is shared over all spine bones |
| Collar bones | rise with a raised arm by a third, go forward with a reach, lift with the breath |
| Forearm and hand | the thumb is on top when the forearm is level, the palm turns to the thigh when the arm hangs; the turn is shared by forearm and hand so the skin does not wring |
| Fingers | section 4 |
| Head and eyes | the neck takes 45 % of the head's turn; eyes, if there are any, go to the point looked at |
| Wide bodies | the body's width is measured at sixteen heights and the arms are held clear of it |

What was tried: the library's own figure (`js/figure.js`: a detailed person made from nothing, so that there is a
model to test with and to show that is free of anyone's rights) under five ways of naming bones, in centimetres lying down,
in a pose that is not its rest pose, slight and heavy; and four sample models that others publish for testing viewers
(three with Mixamo's skeleton, one whose bones are called `leg_joint_R_1`). **No file from Meshy itself was at hand.**
Its names are covered and tested on the figure, but a real one is the first thing to try next.

Not yet: four-legged models (the mapping is the same work again: hips, shoulders, neck, tail), faces, hair and
skirts that swing, and the same code in C for Unity and Godot. There, until then: Unity's Humanoid avatar and
Godot's humanoid profile can carry the clips of `gaitbake --fit` or of `templates/3d` to a model, by retargeting.

## 4. Hands

Asked for while this was being built: fingers and fists that move when nothing is held, and hands that do something when
they hold or take a thing. The options, looked into first:

| Way | What it gives | What it costs |
|---|---|---|
| Recorded hands (motion capture, or data sets of people grasping things such as GRAB [10]) | the finest detail | licences that rule out many uses, large files, and a hand that only knows the things that were recorded |
| Fingers found from recordings to suit the arm's movement [11] | good for talking with the hands | a database at run time |
| Fingers as weights on springs, bent by gravity [12] | a loose hand that is right in every direction of the arm | says nothing about holding |
| Solving each finger onto the surface it touches | exact contact with any shape | needs the thing's shape, and time for each finger |
| **A few hand shapes, chosen by what the body is doing, joined by springs** | every state the library knows about, nothing to download, the same in every language | a grip fits the kind of thing and not its exact size |

The last was built (`js/hands.js`, `python/clio_motion/hands.py`). What speaks for it: how a hand is shaped depends on
few things at once (Santello, Flanders and Soechting 1998 [7]), and of 33 kinds of grip that have been told apart [8], six did
nearly 80 % of a house maid's day and nine a machinist's [9].

- **At ease** the joints stand as measured on forty people [13]: knuckle, middle and end joint of the index 27, 26 and
  10 degrees, of the little finger 29, 34 and 12. The model's own rest pose is taken out first, so these are the
  angles in the end, whatever pose it was made in.
- **Restless.** With `life`, each finger drifts by itself, and every few seconds a hand half closes, the thumb rubs the
  finger, the fingers drum, or the hand is stretched. Less when walking. A long hold is shifted now and then.
- **Moving.** A walker's fingers trail the arm. A runner's hands are half closed, some people's more than others'.
  In the air and when struck they open; in the water they are flat.
- **Fists** on guard, tight when one is thrown.
- **Taking something**: the hand opens on the way, is widest about two thirds along [14], and closes as it arrives. It
  opens again to let go.
- **Holding**: a bent-finger hook for a handle, a rung or a crate; a fist round a sword; a trigger finger, which pulls when a shot goes; a
  hand under the barrel; the ear of a cup; fingertips for a mushroom; a round grip for an apple; a flat one for a book. The
  forearm turns so that the thumb lies along what is held, and the wrist is placed so that it lies in the grasp: a
  handle is within 0.1 mm of where the fingers hook it.

Measured in `js/test/model_test.js`. Not done: fingers that stop at the surface of a thing of any size, two hands
working on one thing, hands that talk, touching one's own face or clothes.

## 5. Stairs

What was wrong: to a walker's feet a flight of steps was uneven ground. They came down across the edges, one step took
two treads or none, and going down looked like going up played backwards.

What is known. People come down with the hips and knees far less bent than they go up (the hip by about 28° less), and
with the ankle bent up further [16]. Which part of the foot lands first depends on the person and the speed: in one study
of the descent of 17 cm steps people who landed on the front of the foot had less bending load on the knee [17], and in
another young people are described as setting the toes down first [18]. Young people let the body come down fast and stop
it at the landing; older people lower it under control all the way [19].

What was made of it. Once a step the ground ahead is looked at in 40 places, and the edges in it are found to about a
centimetre. A step goes to the tread that is as many on from the other foot as are taken in a stride: one walking, two
running up. The stride is then two treads long and the steps come as often as feet can follow, so that people slow down on
stairs by themselves: down at 0.83 m/s when 1.2 is asked, up at 0.55. Going down the ball of the foot lands near the
edge with the foot tipped 22° forwards; the hips stay up on the leg behind and drop late; the landing pushes the trunk
forwards a little and the knee gives. Up to 35 % of speed is gained on the way and lost again over the next second or so,
which is what the body's own weight does to somebody coming down.

Measured (`js/test/stairs_test.js`, six people each): every step down one tread; no foot across an edge; the knee's sharpest
change of speed 26 g walking down (over 500 g before), 57 g up; nobody falls running down at a run asked at 4 m/s.
The speeds and the 35 % are ours, set by eye; none of the papers was read in full.

## 6. Fingers where there are none

The hands of models rigged by Meshy have fingers in their shape and one bone for all of it. `js/fingers.js` measures, over
the hand's own surface, how far each corner is from the wrist. The places further away than all around them are
fingertips; how far back one has to go before two of them join says how much of a finger each is, and the one that joins
from the side is the thumb. A glove whose fingers are one piece is parted by its width. The joints lie along the middle of
each finger where anatomy has them [20]. Tried on two models from Meshy (707 to 877 faces a hand): on one all five
tips were found, on the other the thumb and a block that was parted.

What the hands do with them is as in part 4. The palm is still taken to be where the arm has it, not where the mesh has it.

## 7. Creatures

A body that is not a person's is described to the core by its legs alone: where each hangs, where it stands, how far it
reaches. From these follow

- the gait: four legs one after another and then a trot, pairs of three or more in two alternating sets, an odd number
  round the body by every second one, so that the two beside a lifted leg are always down;
- the stride: as far as every leg reaches from its place, and no further than leaves the legs clear of each other at
  every moment; the body carries itself up to 14 % lower than in the file if that lets it stride out;
- the top speed: the lesser of what bodies of that leg length do (the Froude number) and what the legs can be brought
  round for.

The three models of CLIo Rig (`js/test/bodies_test.js` with the files as arguments), standing, walking, at top speed, turning and on rough ground: no foot slides by a hundredth of
a millimetre from one 120th of a second to the next, no leg is asked for more than it has, and the sharpest change of speed of
any joint is 49 to 76 g.

Legs that do not go through each other. At first only the feet were kept apart. On the six-legged model the hips of one side are
16 cm from each other and the legs 9 cm thick, the hind knee points forwards and the middle one back, and in two frames
of three one leg was up to 4 cm inside the next. Now each leg is taken as a row of balls as thick as its surface. When the
model is opened the walk is played through on them, slowly, fast, standing and in a turn, and what may be changed is changed
until no two balls are closer than touching (or than they are in the file): where the feet stand, how far the knees
point outwards, how low the body is, how long the stride is, and with six legs or more the order of the steps, which
may run from the front to the back along each side with half a turn between the sides. That takes about a second. For the six-legged
model it chose just that, with the knees 48 to 66° outwards, and a top speed of 1.1 m/s in place of 1.4. Counted on the meshes, from the
corners of one leg that lie more than 2 mm inside another: 542 at the worst moment before, 15 after; on the four-legged one 470 before, 22 after.
What is left are knees that brush the thigh behind them in tight turns, and the hind knees the belly, by about a centimetre.

What is ours and not measured on any animal: the spine's 6° of turn with the steps, the waves along tails and tongues, and
the drift of head and jaw.

## 8. Sound

What went wrong first. A trial put servos, cloth, breath and air around every step and then raised the loudness in several
passes. Before the passes the steps of a walking person stood 35 dB above what was between them; after them they stood 5 dB
below it. A listener called the result cacophony, and it was.

What was made of it.

- Marks, not layers. The core already says when a foot lands and lifts, and when something is hit, taken or put down. Those
  are the only things that set a sound off. Still bodies are silent.
- Levels against the step. Each sound is measured when it is made: its loudest 30 ms, weighted as in ITU-R BS.1770 and without
  what lies under 120 Hz, which a telephone does not play. All others are then set 10 to 33 dB under the step.
- A thud is kept within 5 dB of the rest of its step for the same reason: a shoe on concrete came out as three quarters thud.
- No compression. The whole is turned to -21 LUFS or as near as the peaks allow, and only the tips of the hardest blows are
  held, by 5 dB at the most.
- One space for all: a few early answers and a tail that loses its high tones first, the same for every sound of a scene.

Bodies. A claw is a thin hollow tube, much damped, that touches down with two or three tips a few milliseconds apart. Shell
plates slip while the leg swings, most in the middle, where the joints turn fastest. Wet skin slaps down and lets air
go in bubbles: one of radius a rings near 3.26 / a Hz [21] and rises a little as it goes, with the damping van den Doel
gives [22]. A breath is noise through a throat as long as the body is large, and falls in with the stride, a whole number of
strides to each: running mammals do that [23]. Which number, and all the levels, are ours.

Measured on four films (`js/test/foley_test.js` does the same on made-up walks): steps 11 to 35 dB above what is between
them, each within a thousandth of a second of its landing, and the page and the command line give the same samples.
Whether it sounds right was not measured; that takes ears.

### Added in 0.37

A listener noticed that the steps sounded like clockwork, and they were: 0.4 to 0.7 % from stride to stride (section 9). Next to
the rhythm itself, three things were done. Every leg has a voice: of its sounds some 5 % higher or lower in a person, up to
11 % in a creature, up to 1.3 dB stronger or weaker, heel to toe between 0.7 and 1.3 of the usual time. What a person has on his
feet changes the thud, the edge and what is heard after it. And a limb in the air is heard only when it is fast: the sound of a
body in a stream grows with about the sixth power of the speed, so a walk of 1.4 m/s is silent, and a run at 3.8 m/s has 26 dB more.
These numbers are ours, set by the reasoning above and checked by measurement only.

## 9. Rhythm

Strides of people who walk are not alike, and not simply random: a stride is related to those before it, over a hundred strides
and more, and this goes when they walk to a metronome [24, 25]. In dogs trotting on a treadmill what was measured of a stride
varied by 1.6 to 3.5 % within a dog [26]. In flies the legs keep an order that shifts with speed, and at each speed only
loosely [27].

What was made of it. The pace drifts on two scales, some ten steps and some fifty, which looks like the long memory over
the length of a scene and costs two numbers. Each step comes sooner or later than its turn, by a new small amount every
time and by one that belongs to the leg. On more than two legs each foot also comes down a little beside its place, now
lifted higher, now less. A machine has a third to a half of it. On stairs the treads set the time.

Measured on 70 s each (`js/test/rhythm_test.js`):

| | stride varies by | one stride against the next (correlation) |
|---|---|---|
| a person walking | 2.6 % | 0.5 |
| a hyena trotting | 2.7 % | 0.3 |
| a scorpion | 3.8 % | 0.35 |
| the heavy mech, the spider mech | 1.0 %, 1.4 % | 0.1, 0.4 |
| any of them without life | 0.2 to 0.7 % | |

## 10. Knocked down

Whether someone can keep his feet depends on where his weight is heading: its place plus its speed times the square root of
leg length over gravity [28]. We use that for the way he falls, and a plain threshold on the speed the push gives him for
whether he does. People who fall do not fall at random: the arms go out and the wrists meet the ground at about the time the
hips do, and a fall to the side turns the trunk [29]. So the muscles here do nothing for a tenth of a second, then try one
step, put the arms out, bend hip and knee, tuck in the chin when going backwards, and let go once the trunk is down. The
strength of each joint, the threshold and the times are ours; the shares of the weight follow the usual tables (as in [30]).

A joint at its end stops a limb and never throws it. The first version pushed limbs back to where they may be, which
fed energy in, and some bodies never came to rest; now the limit only takes speed away and brings the limb back at a walk.

Measured on 72 pushes from all sides (`js/test/knock_test.js`): all go down, all rest, half of them within about 2 s; no bone
stretches by more than 8 mm; pushed while standing they end up the way they were pushed; in 9 of 10 a hand is first on the
ground; knocked out, the head hits harder. Very hard blows turn a body right over.

### Up again

Grown people do not all get up the same way. Asked to stand up from the back,
a quarter of 32 young adults used one and the same combination, straight up through sitting and squatting [35]. In another
study the most common way was to push with one arm and reach with the other, the trunk coming forward with a turn, and to
come up through a squat with one foot behind the other [36]. Older people, filmed with markers, sat up, or sat sideways, or
rolled over [37]. From lying to walking away it takes people of 20 to 50 about 3.7 s, those over 60 about 5.7 s [38].

So there are two ways here: from the back over the seat with one arm pushing and the feet a little apart, and by hands and
knees with one foot set forward. Which one is a matter of how far he would have to roll and which way he wants to face. The
places for hands, knees and feet are laid out first, from where he lies and how long his limbs are; trunk, head and limbs
then go from key to key, each at its own time, the head first and the chest before the hips. In each step what bears weight
is held, and bones, ground and body are put right around it. The timing is ours, set so that the whole comes near the
measured one: 2.7 to 3.9 s over 72 falls, half of them within 3.2 s. A check that we did not aim for: once he is off his back or his front, his centre of mass is
within 9 cm of the area he stands on in 19 of 20 moments, though nothing in the method asks for it.

### Over what lies about, and on what is wet

A foot that is caught early in its swing is lifted over the thing, and the leg he stands on pushes the body up to win time; caught
late in its swing it is put down before the thing at once, with a short step; the first answer comes after 60 to 140 ms [39].
Both are here, as two ways of the foot. People who saw a thing 25 mm high carried the foot 64 mm over it, about three times
as high as in plain walking, and higher over higher ones [40]. In older people who were tripped, walking fast was what
told those who fell from those who did not: 91 against 68 % of body height a second for one way of catching oneself, 93 against 68
for the other [41]. So whether he catches himself is here a matter of his speed, with a smaller part for how high the thing is, and
some luck. The numbers are ours. In 20 people each: up to 1.4 m/s nobody fell; at 1.8 m/s 8 fell over a thing 20 cm high and
18 over one of 30; running, all did (over 10 cm most of them ran clean over it).

A foot slides when the step asks more of the floor than it holds. What a step asks grows with its length. People who thought the
floor might be slippery asked 16 to 33 % less of it, with shorter steps and flatter feet, though they were told to walk as
usual [42]; he who takes care here (`heed`) does the same. On ice (0.05) everybody slips from 1.4 m/s on and falls, or walks slowly, slips a
little and stays up; on oil (0.12) runners fall; on wet tiles (0.2) hardly anybody even slides at a walk.

## 11. Wings

How often a bird beats its wings when it cruises can be told from its weight, span, wing area, gravity and the density of the
air [31]; the formula gives 4.4 beats a second for a flying fox, and 8.7 for a pipistrelle, which is slower than the ten or more
that small bats show. Animals that cruise, in air or in water, keep f A / U between 0.2 and 0.4 [32]: that gives how far the
wing goes. Bats draw the wing in on the way up, which saves a third of the cost of swinging it [33], and at low speed turn it
over [34]. Here the wing is up to 22 % shorter going up, comes forward going down, and its tip follows a tenth of a beat late.

A model on a stage is small, and would beat like a small animal. It is therefore shown as if it were five times its size
(`big`), and time runs as the square root of that. The body hangs from a lift that comes and goes, which gives how far it bobs.

### On a body that has none

`js/winged.js` puts such wings on a person. No person could fly on them: what is kept is the beat that the formula gives for
their span, the elbow and wrist that draw in on the way up, and a body that lies the flatter the faster it goes, as those of
birds and bats do. What is ours: the shapes of the wings, how they fold on a back that stands upright, the crouch before and
the rearing up at the end. A feather points between two fingers of the wing, so that a closing hand stacks them. The skin is
laid from finger to finger in each step and bellied by the load; it cannot tear, for it has no weights.

## 12. What it weighs

What is known (abstracts, all found through PubMed): soldiers under a load on the back lean the trunk forward [54], and so do people with a
pack; with the same load in front they stand more upright [55]. A load on one side is answered by the trunk and hips on the
other [56]. The forces under the feet grow with the load [51], and where on the body it sits changes them [53]. Loads make strides shorter, keep both feet on the ground for longer and let the pelvis turn less [52]. Carrying a
rifle of 4.4 kg raises the shock of the foot and the forces to the side, and the reason given is not its weight but that the arms
cannot swing [50].

Here every thing has a mass and a point where it balances. The upper body with what it holds is one scale: the trunk leans until the
common middle is over the feet again. It does 60 % of that by leaning, up to 14 degrees back and 10 to the side; hips and ankles do the
rest. Strides, the share of a step with both feet down, the swing of the arms and the turn of the hips follow the sum of the load
against the body's own weight, as in [52]. All of the amounts are ours; the sources give the direction.

A gun is turned by a spring that knows its moment of inertia about the hands: a heavy one starts late, swings past and comes back.
The kick of a shot is divided by the mass, so a light gun jumps more.

## 13. Manners

What differs between how men and women walk is small against what differs from one to another, and part of it is build. Measured on
walkers (found through PubMed, abstracts but for [47]): women tip the pelvis more from side to side (9.4 against 7.4 degrees in one study
[44]), turn hips and trunk more and swing the arms more, with a steadier trunk and head [43]; thorax against pelvis turned 7.7
degrees in women and 5.6 in men [48]. Men sway the shoulders more, women the hips [46]; men take longer steps at a lower
cadence and hold the elbows further out [47]. Which of these people read as man or woman was taken apart in [45]; from the front,
build says more than movement [47]. People used to carrying loads walk with the same mean and less variation [49].

From that: sixteen numbers over the average person's. `man` and `woman` keep to what was measured. `trained man` is a character and
no measurement: feet 15 cm apart instead of 10, toes out, the chest rolling 8.7 cm where the average is 1.8, elbows 6 cm out,
hands half closed, 105 steps a minute instead of 120, and half the variation. `much` scales all of it, up to one and a half times.

## 14. Where the jerks were

Three kinds. **Time.** The pages stepped 120 times a second whatever the model's size; time on a small model runs faster (as the
root of its size), so every fifth or sixth picture held one step more than the others and moved half as far again. Now the
time between two pictures is divided evenly. This looked like jerky physics and was none.

**Rules that switch.** A rule such as "if the leg is out of reach, lift the foot" is right on both sides and wrong in between: the pose is
the same and its speed is not. Found by looking for the largest change of speed from one step to the next at every joint
(`tools/jerk.js`), and mended one at a time by letting each rule come on by degrees.

**What is left.** Blows, stumbles and changes of mind cannot be smooth inside and need not be. The motion filter takes the change of
speed at the moment it happens, makes the pose go on as it was, and lets the difference wear off, critically damped, in about a
tenth of a second. This is the idea of inertialization, known from David Bollo's talk on Gears of War at GDC 2018 (named from memory, the
talk was not looked up). A low-pass filter would have been simpler and makes every step late by as much as it smooths.

Largest change of speed in one step of a 60th of a second, before and after: toes 159 to under 10 radians a second; a foot that stops 47
to 3 m/s; the hands in a jump 87 to 5 m/s; the walking knee 1.9 to under 0.9 m/s. Still there: the knee as it lands from a
jump, and running hard down stairs.

## 15. A gun read off its outline

Seen from the side on a grid of 240 cells. The longest way through it is the barrel's direction. The muzzle is the end
where less hangs down: the lowest point of each end counts, and on which side of the middle most of what lies low is. What hangs below the body is followed downwards level by level: the rearmost piece is the grip, the next one the magazine; a short
piece at the very end, with a longer one before it, is the stock's toe and is passed over. The other hand goes under the body, further on, where there is
something to hold and an arm reaches. Tried on five models of 296,000 to two million faces, on their light versions of 6,000 faces, and on
the library's own guns turned eight ways: all are held right way round. What it cannot see: how long the thing is meant to be, and
whether a long gun is a rifle or a shotgun. So length, weight and kind can be set.

## 16. A shot, and who stands behind it

**How hard.** A shot pushes back with as much momentum as leaves the muzzle. Measured: 1.38 pound-seconds for a 5.56 mm round (6.1 N s), 3.52
for a 12-gauge buckshot load (15.7), 2.93 for a 40 mm grenade (13) [57]. Here it is the gun's mass times the speed at which it kicks: 6 N s
for the rifle, 13 for the shotgun, 7 for each round of the chaingun, 20 for the launcher, 4 for the pistol. (A real rocket launcher
lets most of its push out at the back. This one is a game's.) A gun heavier than ours of its kind is taken to fire something heavier.

**What it does.** People who stood and fired a hunting rifle freely were filmed for a thesis [58]: the rifle went back 10 cm, the body's middle
7.6, the shoulders tipped back by 5 degrees and the muzzle rose by 4; the feet stood 37 cm apart. That push is nearly twice a 5.56 mm
round's, and goes against people who do not lean in. Rifles of 12.7 mm shoved the gun back by 36 to 68 mm and the head by 26 to 45 with
a muzzle brake, about twice as much without one [59]. The head is moved through the body and later than it; how far depends on gun and stance [60, 61].
With more recoil the shots go high [62].

**How it is done here.** The push goes along the barrel and into the body where the gun is held. Above the hips it tips the trunk back,
beside the spine it turns the shoulder with the gun away, and the hips go with the whole. Each of these is a spring; the head is a
fourth, hung on the trunk, and stays behind for a moment. A single rifle shot moves the chest 27 mm, a shotgun 61, and in a
second and a half he stands as before. The barrel is turned back against the shoulders by three quarters, and the eyes stay on the target.

**Standing to it.** Whoever expects it puts one foot ahead, bends the knees and leans in: the more so the more momentum
comes a second, the heavier the gun, and most with a chaingun (left foot 32 cm ahead, 36 cm wide, hips 4 cm lower than with a rifle). In a burst he gives way
first, 9 cm with a rifle, and from the third or fourth shot leans further until the pushes are met. When it stops the lean is still there: he
comes forward before he stands. More than a stance can hold, from about a quarter of a metre a second for the whole body, sends him a step back.

Taken from the sources: how hard a shot pushes, about how far gun, trunk and head go, and that they go in that order. Ours: the
stance, how soon he leans in, where a step begins. How he stands is as games and drill have it, and was not looked up.

## 17. The butt, the eye and the pump

**Where the butt belongs.** In the hollow between the front of the shoulder muscle and the chest, the top of the butt at the collarbone or just under it [63]. How far
from the middle nobody seems to have measured; we take about 15 cm on a man 38 cm wide at the shoulder joints. Up to 0.41 the butt stood 8 cm inside the
chest, 15 cm inwards of the shoulder joint, and the eye 34 cm above the bore. Only moving the butt does not work: the other hand does not reach the wood any more. So
three things are found together, by trying (a grid of 3 cm steps in height, turn and hold): how far the trunk is turned, where the hand holds, and where the gun
lies, with both elbows bent and the gun outside the body. The rifle needs 4 degrees of turn, the shotgun with its wood further out 30.

**Which comes to which.** The army teaches to bring the rifle up to the head [64]. That alone is not enough here: 29 cm would be left. So the shoulder lifts
the gun as far as it goes, and the neck does the rest: forward, down and over to the side, until the eye is on the line of sight. The gun is there after
0.2 s; the head follows it down. From muzzle low, the butt stays where it is and the gun turns about it [64].

**Compared.** Ten trainers with an M16 held the right upper arm 52 ± 7 degrees forward and the left 32 ± 9, with the left elbow at 103 ± 10 [65]; nine riflemen had the
hands 16 to 34 cm apart, 25 on the average [58]. Here it is 41 and 81 degrees, the left elbow at 144, and 17 cm with the rifle, 28 with the shotgun. So our man has his
left arm longer and higher than people of that school. That goes with a gun held at the height of the eye and an upright trunk.

**What moves the aim.** The turn of the trunk, the breath, the step and the kick all move the shoulder, and the gun with it. The trunk and the barrel are
therefore worked out three times over in each step, each time with what is still missing at the target. Left over are a few centimetres at ten metres.

**The pump.** Its way, 10.5 cm, was measured by an owner on two guns [66]. The times are ours: 0.18 s back, 0.19 home, beginning 0.05 s after the shot. A teacher of it has
it pulled inside the recoil, all the way, and pushed home at once; beginners pause twice [67]. The hand would pull the gun off the shoulder; the
right hand holds it there, and the left elbow bends.

**Loading.** One shell at a time, the gun turned over in the shoulder so that its gate can be seen [68]; one second for each, which is a guess for somebody trained.
The hand's way is eased in and out, down to the belt, up to the gate under the gun, and in with a push. Whoever has to shoot stops loading and shoots.

**Not yet.** The bolt, the lever, barrels that hinge; the magazine's change in its phases; a launcher's eye at its sight; the left-handed.

## 18. The edge, the hips and the holes in front

**How fast.** Among nine people fencing with the longsword the fastest point went at 14.1 m/s [69]. Our slash went at 37 and our chop at 49, with a shorter sword in one
hand. Now they go at 13 to 14.5, the thrust at 5, and a blow takes 1.3 s from guard to guard, of which 0.45 are the cut; six kendo experts
were seen to cut in 0.36 ± 0.08 s [70], with a lighter bamboo sword.

**The edge.** Hand and blade are turned together in one plane about a point between his shoulders: the way of the edge is then the way of the blade by construction, and
the wrist does not have to be corrected afterwards. Before, the hand went along a drawn curve and the blade pointed where it liked. What is left is up to 4
degrees, from the turn of the trunk, which goes on under the arm. A thrust is not turned at all: the hand goes along a line, and so does the point.

**From the ground up.** In a full swing with a bat the hips are at 714 degrees a second before the shoulders are at 937 [71]; in a boxer's straight punch the hip reaches 1.6
m/s, the shoulder 3.1, the elbow 6.7 and the fist 7.8 [72]. Our slash had no hips at all, and 1480 degrees a second in the shoulders. Now the back heel rises, the hips turn at
130 to 240 degrees a second, 0.08 to 0.13 s later the shoulders at 140 to 300, and the point is fastest last. A one-handed cut out of a guard is less than a swing for a home run, so we
stayed well below the batters. The straight punch: hip 1.2, shoulder 2.3, fist 6.4 m/s. The foot in front comes down within 0.09 s of the blow. In a fencing lunge the hand
starts 0.07 s before the foot in skilled people, 0.13 in beginners [73]; ours lands with the blade, as in the older teaching for the longer cuts.

**How heavy.** The speed of a swing falls with about the 0.27th power of how hard the thing is to turn, its mass alone hardly matters [74]. The time a blow takes
grows by the same power. That was found on rods and four students, so it is a rule of thumb.

**One after another.** The next blow begins where hand and blade are, and at the speed the hips have. Where it began at rest, hips and shield jumped. Five in a row are worked
with no more than 50 m/s² at the chest.

**The shield** is in the way of a right arm that cuts across. It goes aside and down by so much as each blow needs, found by trying, and turns less than the shoulders do.

**Muzzles.** A gun's model is looked at from the front, as a relief of 180 by 180 points, and water poured over it: what stays full is a hollow. The round ones near the front end, about as
large as the best of them, are the barrels. On the five guns we had it found one, two or four, as many as one counts by eye. No study behind it, only a rule that worked. What it cannot know is
whether four barrels fire in turn or together.

**Not yet.** Two hands on the hilt, and the katana's own way; an axe; the elbow of the punches, which swings out at 11 to 12 m/s where the
boxers' reaches 6.7.

## 19. At somebody, and what comes back

**How far apart.** Kendo experts wait 2.7 to 2.8 m from one another, head to head, and can strike from 2.65 m with a sword of 1.2 m; nearer than 2.8 m one goes in as the other goes out, and at 1.0 to 1.1 m
they hardly strike at all [70]. That is the weapon's length and 1.45 m. With our sword of 0.95 m two people wait at 2.4 m, from where nobody is reached without a step.

**Aiming.** A blow is a whole: the plane, the arm and the blade belong together. So the whole of it is tipped up or down and turned about the shoulders until its best part (the last third of
the edge, or the point) goes through what it is aimed at. What is still missing is made up for by the step, from 6 cm back to 52 cm forward, and only the last few centimetres by the arm. From 1.35 to 1.8 m away it passes within
5 cm of the point.

**What stops it.** The blade is taken along its way in steps of about 1 cm and tried against rounded rods: head, trunk, arms, legs, five for the shield, one for the sword. Where it touches first the cut ends:
the hand springs back, by a twentieth of the cut from something hard and by less the more it gives way, and the hips and the front foot, which nothing stopped, run out over 0.04 s. The push
that is told is the speed there times what the sword weighs there as it turns about the hand, with 0.6 kg for the arm behind it: 9 to 22 N s. For a measure: a bare fist, untrained, gives
19.6 ± 6.6 [79]. We found no measured pushes on shields or in parries; how much of it a body feels is set by eye.

**Seeing it come.** A kendo strike takes 0.82 ± 0.09 s from the first movement of the body to the hit [78], of which the sword is seen to go for 0.36 [70]. Our blows are seen for 0.54 to 0.68 s, and that is told with place, way and
time from the first step of the wind-up. Elite fencers needed 0.35 ± 0.03 s for a defence once they moved [75], and to begin to move 0.17 s at a coach's sign [76] or about 0.4 s against a kendo
opponent on a screen [77]. So a defence that waits for the cut itself is late, as it is in the hall: one has to go by hips and shoulders. The two in `js/fence.js` need 0.15 to 0.32 s before they do anything, the shield is there
0.15 to 0.2 s later, and they do nothing in one case out of four.
In twelve minutes of their fights 427 blows were struck, 293 met a shield or a blade, 86 hit, the others went past. That is four times as many as in a kendo match [70]: a fight to look at, not a model of one.

**The shield** goes to where the blow will pass a little before it gets there, and turns to face it. In a small trial with a replica a shield pushed forward to meet the blade turned it away, and one held still let the blade bend over
its rim [80]. How far it goes is limited by the arm: 14 cm forward, 24 up, 36 down.

**The parry** is laid across the other blade: at right angles to it and to the way it comes, 16 cm before the place it is aimed at, met 30 cm from the hand, the edge towards it. The point is up, and down for
low blows, which is what the shoulder allows without a turn of the whole body. This follows from the geometry and from fencing's old rule of the strong and the weak part of a blade; no measurement stands behind it.

**The feet.** Two things looked wrong until they were taken away: the left foot stepped while the right one was in the air for the blow, and when a foot was given another place on its way the hips fell by 11 cm in one step of time. In a blow the
left foot waits now, and a foot goes on to where it was sent.

**Not yet.** Blades that bind and slide; disarming; throwing the other one back with the shield; a third man.

## 20. Two hands on the hilt, and out of the scabbard

**The two swords.** Some sixty longswords of the 13th to 16th century are 115 to 117 cm long and weigh 1.5 to 1.7 kg [84]; 39 modern katana have a middle value of 104 cm, of which 72 are blade, 1.13 kg, and a bend 17 mm deep [83].
Ours are 1.16 m and 1.5 kg, 1.04 m and 1.13 kg. The bend is small, but a straight one does not read as a katana.

**What tells them apart.** Not the speed. A longsword is held at the right side or the shoulder, the left foot ahead, the point up to the face, high, or before the face [87]: he stands turned a little away, and a blow from the right takes the right foot with it. With a katana
the left fist is before the navel, on the middle line; the right foot leads and stays the leading one; hips and shoulders are square to the other one; the left heel is off the floor; and the feet are close together, 12 to 15 hundredths of
his height from front to back [82]. The cut comes down over the middle and stops with the point a little above level, where a longsword goes through to the other side. So each has its own guards, its own lead foot and its own table of cuts; the
code is the same for both.

**How fast.** In a kendo strike at the head the bamboo sword turns at 1037 ± 183 degrees a second at most, in students, and at 969 and 1068 in two masters of the eighth grade [81]. A longsword's point was seen at 14.1 m/s at most among nine fencers with sensors on them [85]. Ours: the katana 742 to 802 degrees a second
(from below 935), 15 to 16 m/s at the point; the longsword 586 to 654 and 12.7 to 13.7 m/s. The katana stays under kendo, whose sword weighs half as much. No measurement of a cut with a real katana was found.

**Both hands reach.** The right hand has the way, the left one sits 13 to 14 cm behind it. Where one of the two would have to go further than its arm is long the whole sword comes nearer, a little for each hand in turn, four times; and each shoulder goes with its arm by up to 6 cm.
Two hands reach less far than one: a slash lands 1.17 m from him with a longsword and 0.99 with a katana, and 1.19 with the shorter sword in one hand. An iaido teacher gives 15 cm for the same thing [88]. The step makes up for it.

**Out of the scabbard.** All we found about it is teaching, and nobody seems to have measured how long it takes. The left hand takes the scabbard's mouth first; the right one comes to the hilt; the scabbard is drawn back along the hip while the blade goes
forward, or an arm would be too short for it; about a hand's width is still inside when the cut begins; and one does not look [86, 88]. Here, as long as the point is in it, the blade lies on the line from the hand to the scabbard's mouth, and the scabbard with it, so the two
cannot come apart. The left hand draws it back by 11 cm for a katana, 7 for a longsword; the right shoulder comes round to the hilt and goes away again with it. At 0.7 of the time the point is free and goes round to the front. Our times, 1.05 s for a katana, 1.15 for a longsword, 0.85 for a sword,
are set by eye. Putting it back is the same way backwards, slower.

**The parry** has no shield to help. It is met further out, 24 to 42 cm before the place the blow is aimed at, before it comes to a shoulder; the point stands up, or hangs down when both hands reach that better; and the elbows stay behind the blade. A thrust is met
up to 62 cm out. The first versions put an arm where the blade should have been. Whether the blade is there in time is still a matter of fractions, so while he wards off it counts as 25 mm thicker. In eight minutes of fights 51 blows in 100 are warded off with longswords and 46 with katanas; with
sword and shield it is 74.

**Not yet.** Hands that cross or change places on a longsword's hilt, its second edge, the thumb on the flat; the katana's roll in the scabbard for a rising draw; sheathing with the back of the blade led along the left hand; kneeling forms; anything shorter or longer at the hip.

## 21. It starts in the feet; and work with tools

### Swords

**Feet.** Section 20 gave each sword a lead foot; that was not enough to tell them apart from a distance. Now each has a stance of its own: how far each foot is before and behind, how far to the side, how far it is turned out, how deep the knees, how high the heel behind. For a katana the feet are 39 cm
apart from front to back, both point ahead (the one behind 11 degrees out), and the heel behind is up by 13 degrees. In kendo 0.12 to 0.15 of a man's height was measured [82], 21 to 26 cm for one of 1.72 m; cutting schools stand wider, and so does ours, which has to look like something from across a room.
For a longsword they are 48 cm apart, the foot behind turned out by 43 degrees and the hips turned away by 26; the old text says only which foot is in front and that a blow from the right takes the right foot with it [87]. The angles are ours, set by eye. A fencer's foot behind is
turned out by 68 to 100 degrees by nature [73].

**Steps.** With a longsword the foot on the side the blow comes from goes past the other one: a passing step, 1 m for the foot, 0.45 m for the hips. With a katana the leading foot goes ahead and the other one is drawn up behind it and never passes it, which kendo teaches as the plain step in every direction [89]. No measurement of such a step was found.

**The whole body.** Before the foot leaves the ground the weight goes back over the other one by 5 to 12 cm. In a fencer's lunge that shift begins 0.4 s before the foot lifts, but is only half a centimetre [90]: ours is much larger than life, so that it can be seen. Then the foot, the hips (up to 74 degrees from behind to in front with a
longsword), the shoulders, the arms, the blade. As it lands he is 6 to 11 cm lower than he stood (after a blow from below 2 to 3) and leans 20 to 24 degrees forward with a longsword, 11 to 15 with a sword or a katana; he leans over to the side the blow goes to; and the foot that stays turns on its ball with its heel up. The times are as they were: with a longer way for
the hips the point goes up to 0.7 m/s faster, and a slash reaches 15 to 22 cm further.

**What went wrong on the way.** A blow is aimed while it is being wound up, and where his chest will be as it lands is now further off, so the aim missed by 10 to 18 cm until it was reckoned in. A blade that had been stopped by a post was carried into it by the trunk. A foot sent to a new place in the middle of its step leapt there: it now
lands where it is, or takes another step. Whoever set off in the middle of a blow had a foot at 14 m/s for one step of time; where the feet are sent now goes over from one to the other in half a second.

### Tools

**One place, and back from there.** The same idea as for a gun that is held or a cup that is taken: the thing says where it works and where it is held, and the body follows. A hammer's face, an axe's bit, a pick's point have to be at a given place, going a given way, at one moment. All ways to stand there are tried, knees by back by the
angle of the handle, 3000 of them, each with a price: arms too long or too short, a bent back, bent knees, a handle that is not square to its way. The cheapest is taken. So a nail on a bench is hit standing, one half a metre over the ground with bent knees, and a wall and a tree need no code of their own. It is reckoned once for each new place. The rest of the
blow is laid backwards from there: hands on an arc about the shoulders, the tool turning further than they do.

**The hammer.** People asked to keep up with a beat hammer at up to 4 blows a second; at 1 they wait between blows and then swing at their usual pace [91]. So `rate` below what is usual makes him wait, and above it makes him lift less. We take two a second if nothing is said. The upward way is a full bell of speed, the downward one is cut off
by the impact [91]. The best height for the work is 25 to 35 cm below the elbow [92]: that is where he looks for a nail if he is not told. The wrist turns by 70 degrees on the way [93]. The other hand holds what is hit.

**Axe and pickaxe.** The left hand stays at the end of the handle; the right one starts close under the head, carries it up and slides down to the left one as it falls [94]. The distance is right when the bit just touches the cut with straight arms [95]. To fell a tree the head goes round level, and the hips with it. Of the pickaxe only
teaching was found: straight back, bent far forward, short strokes, not over the head [96]. Heads of different weight are swung at nearly the same speed [97]; no number for it was found. Ours, 11 to 13 m/s, is a guess from the length of the way and its time.

**The shovel.** 18 to 21 scoops a minute is what is advised for light loads, 15 for steady work, thrown a little over 1 m far and not over 1.3 m high [98]. Snow shovellers bend their trunk by 41 to 49 degrees [99]. Ours: 17.6 a minute, 3.2 kg, 60 degrees at the lowest, because the ground is lower than snow; thrown where he is told. Seven places of
the hand and the shovel, with a smooth line through them: in, loosened, up, round, over. It is not yet pressed in with the foot, though everybody does that.

**What went wrong on the way.** From the back into the hands and from the shoulder to the work a tool has to turn over by nearly half a circle, and which way is the shorter one changes from one step to the next. It is now turned from however it lies just then by the share that is left to do; so it cannot change its mind.

**Not yet.** Kneeling; a foot on the shovel; a tool that sticks and is worked loose, more than hinted at; two people at one saw; a sledgehammer; a tool of your own model that says itself where it is held.

## 22. A character as text

The question was what a language model can write so that a correct, moving character comes of it. The findings it starts from were gathered with scripts in Python that such models had written: split the recipe from the geometry; bones as named
segments; weights by one over the fourth power of the distance to the bones listed for a part; a clip as a function of a loop's time; feet to targets; what trails repeats the wave a little later; test every clip by code. All of these are in `js/recipe.js`,
some of them taken one step further.

**What is left to the writer, and what is not.** The writer says what things are and roughly where; whatever has one right answer is worked out. So a recipe has no weights, no angles of knees, no quaternions and no list of bones that a corner may follow. Three rules came out of
trying it, each because the plain reading of a text went wrong without it: *arms hang* unless told otherwise (the rest pose of a skeleton, arms out, is nobody's way of standing); *feet stay* where they stand while the hips move, and the knees follow; *what the first
pose does not name is at rest then* (a thing named in one pose only would otherwise be so all the time). Turns have names with one sense for both sides (forwards, outwards, closes) in place of three angles with signs.

**Weights.** One over the fourth power of the distance to the bone, over all bones of a whole body, was set against `js/form.js` (the nearest shapes, by neighbours in the skeleton only, evened out along the skin) on the same person of 4,000 triangles, bent at nine places up to 135 degrees. In
folded faces and in how thick the joints stay the two are the same: never more than 8 faces turned over, an elbow bent by 135 degrees keeps 67 to 69% of its thickness either way, a knee at 90 keeps 85%. The difference is in what bleeds: 122 corners of 1,995 were held by both legs with the
plain rule over all bones, 21 with the other, and 70 against 28 at the chin by head and neck together. That is what listing the bones for each part prevents in the scripts; here the skeleton says it. A shape that several bones carry between them (a skirt) is shared out by the fourth power, as in the scripts.

**Fewer triangles.** The surface is laid with squares (surface nets, 100), then edges are taken away by what that costs (101), with two costs added: corners carried by different bones, and corners on a border between colours or stiff pieces, are kept. The first of the two was meant to keep
faces where it bends; measured, it hardly matters (3 folded faces against 6 to 8 without it, of 4,000). The second one does: without it a collar was a saw blade.

**Curves.** Keys are joined by a monotone cubic (102, 103), closed for loops. A Catmull-Rom curve, which the scripts used, goes past its keys: a foot that is on the ground at two keys is under it between them.

**What the look over finds.** On five characters made with the scripts all 11 clips close to the last digit, as they must by the way they are made. Other things came to light: in one run the thigh turns by 170 degrees from one key to the next, once for each leg, when the swinging foot passes close under the hip and the
solver in the side plane changes its mind about the knee (its tunic hides it); feet slide 8 to 9 cm in that run and 12 to 15 cm in a stomp and a trot while they are down; fists and feet go 4 to 25 cm into the ground. With the same measure the library's own walk on four recipes slides 0.2 to 1.6 cm, its run 0.1 to 2.0 cm. Numbers like
these depend on what counts as down: here, lower than half a percent of the body's height at both ends of a step of time, and not moving forwards faster than a foot on the ground could.

**What hangs** is simulated live (weights on sticks, air, a wish to keep the shape it was made in, and the trunk and legs as things it may not enter). In a clip from a recipe it is worked out in one go instead: each link does what the bone it hangs from did a moment ago, and leans back from where that goes. That closes in a
loop without running it through first.

**Not there.** Colours are in the corners, not in pictures: no patterns, no letters. Hands are mittens unless fingers are given as bones. The writer's sense of form decides what it looks like; the report cannot see that a face is ugly, and says so. No language model but the one that helped to write the guide has been tried on it.

## 23. What it is made of

The pictures on a character were to need no word about how the surface is cut, since that is the part no text can say. Two ideas from the scripts of 22 are used: a painter with a few named materials, and light worked into the picture (a height turned into a normal map, edges lighter, hollows darker and
towards a cool colour).

**The place, not the map.** Every point of the picture is worked out from where it is on the body at rest. That is solid texturing (104, 105): the pattern fills space and the surface cuts through it, so the borders of the map cannot show. A pattern in plain space has a fault on a body, though: a
stripe that is level on the trunk runs lengthwise on a leg. So the place is told as three numbers of the bone it belongs to: how far along, how far round, and how thick the limb is on the whole. Rings are rings on every limb, the number of stitches round it is a whole one, and fur, scales and feathers
have a way to lie. What has no direction (stone, rust, spots, dirt) stays in plain space, in turned noise (104), since straight steps of the grid showed as straight edges on the first hound. Leather and bark are cells (106).

**Seams, measured.** At corners where two pieces of the map meet, the colours of both were compared on the six examples with pictures of 512 points: on smooth skin they differ by 5.5 to 9.1 of 255 on average, where one point
beside another inside a piece differs by 3.7 to 12.6. In creases, where one shape stands on another and the two sides are painted and shaded differently, it is 18 to 26; there a line belongs.

**The map.** Pieces grow over faces that look nearly one way and are laid flat on their own plane; that stretches what looks away from it, by a factor of up to 1.7 (3.3 for small scraps), and costs nothing to work out. A map that keeps angles (107) would let pieces be larger. They are packed by their outlines and cover 59 to 67% of the
square. One long piece (a lizard from its neck to the tip of its tail) had made all others small, 38%; a piece longer than about the side of a square that holds everything is cut across now.

**Edges and rods.** Wear belongs on edges. How strongly the surface bends finds them, but a thin leg bends as strongly as the edge of a box. So it is also asked what lies behind: four radii in, a box is still solid, a rod and a ball have ended.

**Shade that does not move.** Hollows are found by looking outwards from each place with the distances that the shapes give anyway. It is right for the rest pose only. On a robot the inside of each joint came out black and turned into view with the first step; stiff pieces are shaded by three tenths of what their
neighbours take away.

**Pressed on.** A mouth given as a line in space lies partly under the skin, and nobody who writes a text knows by how much. A painted shape can be pressed on from one side: what counts is how near it comes on the line through each place.

**Time and size.** On two slow cores without a graphics card the six examples take 1 to 4 s with 512 points, 2.4 to 6.6 s with 1024 and 8 to 16 s with 2048; the files have 0.6 to 0.9, 1.2 to 2.1 and 2.6 to 5.3 MB. The recipes are 3 to 7 KB.

**Written from the guide alone.** The lizard and the watchman were written with nothing but `docs/recipes.md` at hand. Four things went wrong, and each was a fault of the guide or of the program: how many bones `"spine": 3` gives; `"rest"` by itself; a ring across the eyes, which only the picture shows; stiff
pieces that folded. No other language model has tried it yet.

## 24. Where an elbow, a leg and a neighbour may be

Five remarks from the first person who used it for long: an elbow twisted while something is held close, a log that falls apart before the axe is there, a kettle with its middle legs in its belly, an arm in the chest with a longsword held high, and groups without a distance. All measurements here are on the library's own bodies.

**Elbows.** Two bones and a hand leave the elbow free on a circle. It was put to the side and down for every hand alike, which is right for a hand at a distance; with the hand before the belly the upper arm then stood 30 to 57 degrees away from the ribs. The way to it now depends on where the hand is as seen from the shoulder: low,
by the ribs; high, further out; high and across the body, in front. Models with thick arms had their elbows let out until nothing touched, whatever it cost; it is weighed now, a turn of one radian against 1.8 cm of overlap. And the turn of the forearm, which a skin can only take along its length, had been
given to the elbow where the arm was bent; more than half of it goes to the wrist again when the arm is folded. After it, the upper arm is at most 20 degrees out for things carried and 32 for a heavy gun, the forearm turned by no more than 32 at the elbow.

**Legs.** The walk of a many-legged body was kept clear of the corner of the trunk that is nearest. On a smooth, round body corners are far apart, so the nearest says little about inside and outside, and legs that begin inside were let be. The distance to the surface itself is used now, inside or outside told by the winding number, worked out only where a leg comes by. The middle legs of the kettle went 9.5 cm in, and go 0.9 cm in.
Deeper than 5% of the leg for a machine and 10% for an animal counts as wrong: flesh gives where a leg begins, and steel does not.

**The log.** What is worked at had listened for the start of the swing. It asks where the edge is now. The edge was 151 to 157 cm above the log as it split.

**Groups.** Two numbers do most of it: nobody nearer than the least, nobody further from his nearest than the most. Places are found by trying, the best of many tries for each next one, inside the outline if there is one; if not all find room, that is said and not hidden by standing closer. While they walk, those beside the leader
turn with him as if on one board, and those behind follow the way he came, or they would cut every corner. Who comes too near gives way by the smaller turn, and slows for whoever is in front.

**Recording live.** A film for a post is worked out picture by picture and may take its time. A recording cannot: pictures come when the machine has them. So each picture is stored with how long it stayed, and the sound runs by its own clock. A slow machine gives fewer pictures and keeps the right speed.

## 25. Life in a clip that is finished

The library's own movement is made anew for everybody, so no two are alike. A clip in a file is the same every time. Two remarks from the one who uses it: the Life slider did nothing for bodies that only play clips, and a crowd of them was one body many times. Creatures that the library walks itself had the same fault where they stood: the angle
between the same bone of any two of five was 0.00 degrees.

**What is changed about the clip is little**, for somebody made it as he wanted it: when it begins, how fast it runs (within a few per cent, and always back to where the others are, or a group that walks would come apart), how far trunk, head and tail go (18 per cent more or less at most). **What is added** is what the clip does not say: where he looks, his breath,
the tail, an ear. Where the head is busy in the clip already, it looks about less. **What is done besides** is another clip of the same file. It must end where it began, within 8 degrees and 3 per cent of his height, and while he travels it may not move what carries him.

**What stands on the ground is left alone.** Which bones those are is read off the skin: whoever has corners within 3 per cent of his height above the ground, and all that they hang from. So a wheel keeps rolling as it should, and a foot does not slide. A snake lies on all of itself, and only its head may look to the sides.

**Wheels.** The street sweeper from the recipes rolled backwards on its left and not at all on its right, and nobody had said so, neither the one who wrote it nor the check. How far a wheel turns is no matter of taste: the way it goes divided by its circumference. So it is worked out now, and what does not fit is said.

## 26. What goes on wheels

The library had no wheels but those in clips. A clip cannot know the ground: on a step it floats or sinks, and in a curve all wheels turn alike. So a body on wheels is driven (`js/wheels.js`).

**One rigid body, and for each wheel one number**, how far it is up from where it stands at rest. Its spring bears at rest what is its share of the weight; as far down as the wheel may hang it bears nothing, so the
length it may hang down decides how stiff the spring is, and no other number is needed. The ends are hard, and dampers hold more on the way out than on the way in. 480 small steps a second, whatever the rate of pictures.

**The ground is met by the rim**, at 17 places from well in front to well behind, and the place where the ground stands furthest into it counts. With one place under the axle a wheel jumps onto a kerb; this way it rolls up its edge. The force goes
from that place to the middle of the wheel, so a kerb also holds the wheel back. The tyre is a spring that gets harder the further it is in: it goes in by 1 % of the radius on the flat, 2 % on rough ground, 10 % at the edge of a step.

**Along the ground** each wheel holds as much as its load times the grip. First comes what keeps it from sliding sideways, and what is left is for driving and braking. What is asked beyond that turns the wheel faster or stops it, and is seen and heard as a slide. Standing, each wheel
is held by the place where it stands, otherwise a parked car creeps down a hill by rounding.

**In a curve** the lines through all axles meet in one point, so the inner wheel turns further: 44 degrees against 28 at full lock. The curve is limited by what the tyres hold, so it slows down for a tight one. Where nothing steers, the two sides go at different speeds.

**What is seen follows from that.** The drone (260 kg, springs 13 cm in and 12 out) noses down by 7 to 9 degrees when it brakes hard, which takes it 3.2 m from 8 m/s, and up by 5 when it pulls away. It leans out of a curve by 2 to 7. An antenna is a spring with a weight that feels the shake of the place it stands
on; a turret looks in the world and not on the body, so it stays level.

**Over on its side** it turns itself back, which no such machine does. It is the same bargain as for people who get up: a thing on the stage that lies there is of no use.

**In a file** every arm swings about its own joint, while the sums let the wheel go straight up and down. The wheel is then 2 to 3 cm further in than they have it, as in a real one. Nothing is stretched: springs are turned towards their arms and the rod slides into them.

**Clips from driving.** A round has to close. On flat ground that is so after one turn of the wheels. Rough ground is made to come again after four, and it is driven until one round is like the one before. In a curve the inner and the outer wheels need different numbers of turns: as
many rounds are taken as make both nearly whole, and the rest is shared out.

**In a group** nothing on wheels can step aside. Each aims at a place on the leader's way ahead of its own, comes over as it drives, and waits where it is too far on. Of two that stand face to face the later one waits. In a hairpin with the leader at 4 m/s the inner ones still touch, now and then, and push each other off.

**Sound.** What rolls is a run of pieces of a third of a second, each begun while the one before fades, so that pitch and loudness can follow: the tyre by speed, load and floor, the motor by how fast it turns and how hard it pulls. Checked by measuring only (louder by 11 dB from 1 to 4 m/s, within 3 dB of itself at a
steady speed, silent when it stands), not by ear.

Not done: tracks, legs with wheels, trailers, a driver in the seat of a car, and C, Python and the plug-ins. Two wheels came next (section 27).

## 27. Somebody on two wheels, or on none

**What keeps it up.** Two wheels in a line fall over, and are caught by steering towards the side to which they fall. Once it moves fast enough a machine without a rider can do that by itself [108], and neither the gyroscopic effect of the wheels nor the trail of the front one is needed for it [109]. So nothing here holds the motorcycle
upright when it is under way: the steering follows from how far it is over, how far it should be, and how fast it is falling. Nobody told it to countersteer, and it does: to turn right at 12 m/s the bars first go 2 degrees to the left, and it turns 0.4 s later. Under about 3 m/s steering is too weak, and the rider holds it, as he does.

**How far it leans** is given by the speed and the curve, tan(bank) = v x turning / g, for a tyre without breadth. A broad tyre stands on its edge, so the body has to go a little further: 39 degrees where the sum says 34, with tyres 12 and 18 cm wide. The force of the ground has to be put at that edge, not under the middle of the wheel; with
the second the machine leaned 35 degrees and turned as for 19. It goes to 44 degrees at the most. Untrained riders were said to stop at 15 to 25 degrees and trained ones at 34 to 40 (measured in 1973, here only from a later paper that cites it).

**The dive.** Brakes push at the ground and the weight is above it, so the fork goes in and the back comes up: 5 to 7 degrees here, from 20 m/s. Left to the full grip of the tyre it goes over its front wheel. The limit is at two thirds of that, put on over a quarter of a second. It stops from 20 m/s in 3.5 s, which is no record.

**What the rider does.** The plain picture, a stiff doll that lies in the curve with the machine, is not what is measured. At low speed, in U-turns and right-angled turns, riders shift against the turn, and lean with it when they are fast; how much differs from rider to rider [110]. Leaning with, into and out of the curve changes how the machine answers
[111]. Here he is upright by half of the bank under walking pace, and goes with it, a little into the curve, from about 6 m/s on. He is on springs: fore and aft, to the side, up and down, sliding, and twisting, so everything reaches him late and goes a little too far.

**The head** is nobody's ornament. Pilots who fly by sight tilt it against the bank, to keep the horizon level in the eye: in one study of nine pilots by about 0.4 of the bank, and hardly further beyond 15 to 20 degrees [112]; others found the same reflex in a simulator, weaker the higher they flew [113]. Riders are not pilots, and no measured number for them was found. He takes back 0.6
of the tilt, 26 degrees at the most, so at a bank of 39 his head is over by 13. He looks where he is going to be, not where he is.

**Behind him** he can look 110 degrees round, from the hips (up to 47), the neck and the eyes. One hand lets go for it and rests behind the seat. **The pistol** is a matter of reach: each arm gets from across the chest to behind the hip on its own side. Which hand takes it is decided by where the target is; if that goes out of reach the pistol
is put away and the other hand draws it. The arm goes round him on that side, never through him.

**On air** there is nothing to hold on to sideways. What turns a hovercycle is its lift, leaned over, as with a helicopter. So it always leans exactly as the sum says, slides on a little when it straightens up, and lifts its nose to brake. The cushion is soft and only pushes. It looks ahead by a third of a second, or it is in the step before it has risen.

Checked: both machines on flat, rough and hilly ground, stairs, a kerb and a ramp at 30, 60 and 144 pictures a second; hands within 0.1 mm of the grips and feet of the pegs; no limb longer; six targets round him hit from rough ground; the hovercycle never nearer to the ground than 8 cm.

Not done: falling off, getting on and off as a movement, a passenger, hanging off to the side as racers do, wheelies, and C, Python and the plug-ins. The sound was measured, not heard.

## 28. Nothing but arms

An octopus was in the library before, as one body with a gait of its own. Here the question was another one: a creature that has no front, no legs and no beat, whose arms take hold of anything, and whose weight has to go where they take it. What was read for it is mostly about animals, and some of it about how films and games have done such things.

**What moves it.** An octopus that crawls goes in any direction without turning to it, has no rhythm in its arms, and is driven mostly by arms that get longer and push; each arm pushes along one line only, so where it goes is a matter of which arms take part [114]. That is the whole plan here. An arm that holds can pull or push along itself and in no other way. What the body wants (a speed, a height,
to lie upright) is a force and a turning moment; they are shared out among the arms that hold, each within what it can give, 120 times a second, and the body moves by what comes out. With no arm holding it goes nowhere. Nobody told the one that creeps to push rather than pull, and 64 % of the force in its arms is push.

**Momentum** is then not an effect that is added. Thrown, its middle falls with 1 g (within 0.2 m/s2) and keeps its speed. Over an arm's reach the arm is a rope; it swings. Gibbons lose energy above all in the collision at each new grip, and choose their grip so that there is little of it [115, 116]; here the arms are soft and take up to a tenth of a second to pull, which does the same
for the look of it. It lets go when it has swung through and is on its way up.

**How an arm gets there.** Arms of an octopus reach by a bend that runs to the tip, helped by stretching, 0.57 on average and up to 1.8 in single stretches of the arm [117]; squids shoot their catching arms straight, in 20 to 40 ms [118]. Both are here. Every link is led round from where it pointed to where it is to point, the first ones first (the bend), or nearly all at once (the squid). The tip flies
where that takes it. An arm has constant volume [119], so its thickness goes with one over the root of its length, and a swelling runs along it when it hauls. Of 16,563 deformations counted in the arms of octopuses, bends were two thirds and stretches a sixth [120].

**The lying end.** The last fifth of an arm that holds lies along the ground, or winds round what it has: it touches with its tip first and then slides on until that part lies. Suckers hold by reduced pressure, and for long [121]. The under side is turned to what it holds, little by little along the arm.

**Who goes next.** An arm looks at nine places and takes the best: near the way it grows or near the way the body wants to go (that weighing makes much of the difference between the styles), not where another holds, rather where the arms together lack something. On stilts the bundles are lifted in turn, never two that stand side by side. Five bundles fell every ten seconds, four and six not once in three minutes:
with an odd number two that are lifted leave a gap on one side. Brittle stars turn without turning, by naming another arm the leader [122]; nothing here has a leading arm at all.

**Rolling.** Each arm is set down where the rim of a wheel would touch, and lifted behind. One caterpillar makes itself a wheel in a tenth of a second [123], with its body; a wheel out of arms is an invention.

**Flowing.** A slime mould goes forward in beats of one to two minutes, and faster the thicker its front is [124]. Here the beat is 2.6 s, or nobody would watch: for two fifths of it the front goes, then the rest is drawn in. The lumps of the body are held together softly.

**From below.** The Bobbit worm hides in its burrow, shoots up, and pulls its prey into the sediment alive; a burrow of such a worm from 20 million years ago, 2 m long, has the traces of it round its upper end [125]. Trapdoor spiders strike when they feel the ground shake [126]. Basket stars wind their arms round what they catch [127]. So nothing is seen of this one before somebody is near. Each arm has a hole of its
own, a ring of them round the prey; it stands, leans to where the prey is, and strikes when it is near enough. Who is held by the foot is pulled to the middle and down, and the ground gives way under him. An arm that has found nothing for some seconds goes down and comes up elsewhere.

**Horror** is mostly a matter of what is left out: no beat to get used to, no front, so that nobody knows where it will go next; stillness and then a burst; arms that are busy while the body rests; weight that stays although it is fast. Accounts from film and games point the same way. The makers of the Mimics in *Edge of Tomorrow* let limbs grow while
others went ([Framestore](https://www.framestore.com/work/edge-tomorrow)), had them turn inside out instead of round, and found it hard to keep them heavy when fast (reports at fxguide and Art of VFX). The creature at the end of *Inside* is twenty-six bodies glued together with spring-like forces
([PC Gamer](https://pcgamer.com/how-rembrandt-princess-mononoke-and-an-emu-with-arms-inspired-insides-flesh-potato)). Here one number, `nerve`, sets how much the speed comes in spells, how far it strays, and how much its arms choose for themselves. No creature from a film or a game was copied.

**Somebody in its arms** is a body of sixteen masses (section 10), pulled by the hips or by a foot. What holds him up at rest is 740 N, and he weighs 736. He pulls back at the arms with as much. The arms have no more than they have: three rocks' weight above that it does not lift him but draws itself to him.

**No flips.** The bones along an arm carry their direction from one to the next, without twist. At a sharp corner, or when the arm points back at itself, such a frame jumps by half a turn, and the skin with it. So no link turns against the one before by more than 50 degrees or faster than 9 to 16 radians a second (an arm that is thrown: as fast as the throw asks), and each place along it keeps looking the way it did and comes round in
its own time. Before that, in the worst creature one bone position in three hundred jumped by more than a right angle from one picture to the next; now one in fifteen hundred, and those are arms thrown from behind in a tenth of a second.

**Checked**: the speed asked for within a fifth, on flat, rough and hilly ground and on stairs; the same way at 24, 60 and 144 pictures a second; no arm more than 10 cm in the ground (15 at the edge of a step); the lying ends where they were put, but for those that the body lies on; never on its back; on stilts three minutes without a fall; under beams 30 m in 9 s; clips in the file as they were recorded.

An earlier thesis moves tentacled creatures by fixing a tip and pulling where the goal is in front of an arm and pushing where it is behind, in a cycle, and names that cycle as its weakness [128]. There is no cycle here.

Not done: arms that do not go through one another (an octopus's suckers do not take hold of its own skin [129]), anchors that tear off, arms that are cut, climbing up walls, feeling the ground shake instead of knowing where the prey is, water, and C, Python and the plug-ins. Nobody has compared the creeping one with a film of an octopus. The sound was measured, not heard.

## Sources

1. Fukuchi RK, Fukuchi CA, Duarte M (2017). A public dataset of running biomechanics and the effects of running
   speed on lower extremity kinematics and kinetics. PeerJ. [10.7717/peerj.3298](https://doi.org/10.7717/peerj.3298)
2. Pontzer H, Holloway JH, Raichlen DA, Lieberman DE (2009). Control and function of arm swing in human walking and
   running. Journal of Experimental Biology. [10.1242/jeb.024927](https://doi.org/10.1242/jeb.024927)
3. Lang C, Schleichardt A, Warschun F, Walter N, Fleckenstein D, Berkel F, Ueberschär O (2023). Relationship between
   longitudinal upper body rotation and energy cost of running in junior elite long-distance runners. Sports 11(10), 204.
   [10.3390/sports11100204](https://doi.org/10.3390/sports11100204) (not read in full)
4. Bodenheimer B, Shleyfman AV, Hodgins JK (1999). The effects of noise on the perception of animated human running.
   Computer Animation and Simulation '99. [10.1007/978-3-7091-6423-5_6](https://doi.org/10.1007/978-3-7091-6423-5_6)
5. Melgaré JK, Rohmer D, Musse SR, Cani M-P (2024). Reactive gaze during locomotion in natural environments. Computer
   Graphics Forum 43(8). [10.1111/cgf.15168](https://doi.org/10.1111/cgf.15168)
6. Hollands MA, Patla AE, Vickers JN (2002). "Look where you're going!": gaze behaviour associated with maintaining
   and changing the direction of locomotion. Experimental Brain Research.
   [10.1007/s00221-001-0983-7](https://doi.org/10.1007/s00221-001-0983-7) (not read in full)
7. Santello M, Flanders M, Soechting JF (1998). Postural hand synergies for tool use. Journal of Neuroscience.
   [10.1523/jneurosci.18-23-10105.1998](https://doi.org/10.1523/jneurosci.18-23-10105.1998) (not read in full)
8. Feix T, Romero J, Schmiedmayer H-B, Dollar AM, Kragić D (2015). The GRASP taxonomy of human grasp types. IEEE
   Transactions on Human-Machine Systems. [10.1109/thms.2015.2470657](https://doi.org/10.1109/thms.2015.2470657) (not read in full)
9. Zheng JZ, De La Rosa S, Dollar AM (2011). An investigation of grasp type and frequency in daily household and machine
   shop tasks. ICRA. [10.1109/icra.2011.5980366](https://doi.org/10.1109/icra.2011.5980366) (not read in full)
10. Taheri O, Ghorbani N, Black MJ, Tzionas D (2020). GRAB: a dataset of whole-body human grasping of objects. ECCV.
    [10.1007/978-3-030-58548-8_34](https://doi.org/10.1007/978-3-030-58548-8_34) (not read in full)
11. Jörg S, Hodgins J, Safonova A (2012). Data-driven finger motion synthesis for gesturing characters. ACM Transactions
    on Graphics. [10.1145/2366145.2366208](https://doi.org/10.1145/2366145.2366208) (not read in full)
12. Neff M, Seidel H-P (2006). Modeling relaxed hand shape for character animation. AMDO.
    [10.1007/11789239_27](https://doi.org/10.1007/11789239_27)
13. Lee K-S, Jung M-C (2014). Flexion and extension angles of resting fingers and wrist. International Journal of
    Occupational Safety and Ergonomics. [10.1080/10803548.2014.11077038](https://doi.org/10.1080/10803548.2014.11077038)
14. Jeannerod M (1984). The timing of natural prehension movements. Journal of Motor Behavior.
    [10.1080/00222895.1984.10735319](https://doi.org/10.1080/00222895.1984.10735319) (not read in full)

15. Pinzone O, Schwartz MH, Thomason P, Baker R (2014). The comparison of normative reference data from different gait
    analysis services. Gait & Posture. [10.1016/j.gaitpost.2014.03.185](https://doi.org/10.1016/j.gaitpost.2014.03.185)
    (not read in full; its averages as given with [pyCGM2](https://github.com/pyCGM2/pyCGM2))

16. Protopapadaki A, Drechsler WI, Cramp MC, Coutts FJ, Scott OM (2007). Hip, knee, ankle kinematics and kinetics during
    stair ascent and descent in healthy young individuals. Clinical Biomechanics.
    [10.1016/j.clinbiomech.2006.09.010](https://doi.org/10.1016/j.clinbiomech.2006.09.010) (not read in full)
17. Jeon H-M, Choi E-B, Heo J-H, Eom G-M (2020). Influence of the initial foot contact strategy on knee joint moments
    during stair and ramp descent. Scientific Reports 10:13922.
    [10.1038/s41598-020-70933-y](https://doi.org/10.1038/s41598-020-70933-y) (found through PubMed; not read in full)
18. Yang J, Yan S, Cao C (2024). Different dual-task paradigm reduce postural control ability and dynamic stability of
    healthy young adults during stair descent. Applied Bionics and Biomechanics 2024:9942042.
    [10.1155/2024/9942042](https://doi.org/10.1155/2024/9942042) (found through PubMed; not read in full)
19. Foster RJ, Maganaris CN, Reeves ND, Buckley JG (2019). Centre of mass control is reduced in older people when
    descending stairs at an increased riser height. Gait & Posture.
    [10.1016/j.gaitpost.2019.08.004](https://doi.org/10.1016/j.gaitpost.2019.08.004) (not read in full)
20. Buryanov A, Kotiuk V (2010). Proportions of hand segments. International Journal of Morphology 28(3).
    [10.4067/s0717-95022010000300015](https://doi.org/10.4067/s0717-95022010000300015) (not read in full)

21. Minnaert M (1933). On musical air-bubbles and the sounds of running water. Philosophical Magazine.
    [10.1080/14786443309462277](https://doi.org/10.1080/14786443309462277) (not read in full)
22. van den Doel K (2005). Physically based models for liquid sounds. ACM Transactions on Applied Perception.
    [10.1145/1101530.1101554](https://doi.org/10.1145/1101530.1101554) (not read in full)
23. Bramble DM, Carrier DR (1983). Running and breathing in mammals. Science.
    [10.1126/science.6849136](https://doi.org/10.1126/science.6849136) (not read in full)

24. Hausdorff JM, Peng CK, Ladin Z, Wei JY, Goldberger AL (1995). Is walking a random walk? Evidence for long-range
    correlations in stride interval of human gait. Journal of Applied Physiology 78(1).
    [10.1152/jappl.1995.78.1.349](https://doi.org/10.1152/jappl.1995.78.1.349) (found through PubMed; not read in full)
25. Hausdorff JM et al. (1996). Fractal dynamics of human gait: stability of long-range correlations in stride interval
    fluctuations. Journal of Applied Physiology 80(5).
    [10.1152/jappl.1996.80.5.1448](https://doi.org/10.1152/jappl.1996.80.5.1448) (found through PubMed; not read in full)
26. Fanchon et al. (2006), on the repeatability of dogs trotting on a treadmill. Veterinary and Comparative Orthopaedics and
    Traumatology 19(2). [PubMed 16810349](https://pubmed.ncbi.nlm.nih.gov/16810349/) (not read in full)
27. Wosnitza A et al. (2013). Inter-leg coordination in the control of walking speed in Drosophila. Journal of
    Experimental Biology 216. [10.1242/jeb.078139](https://doi.org/10.1242/jeb.078139) (found through PubMed; not read in full)
28. Hof AL, Gazendam MGJ, Sinke WE (2005). The condition for dynamic stability. Journal of Biomechanics 38(1).
    [10.1016/j.jbiomech.2004.03.025](https://doi.org/10.1016/j.jbiomech.2004.03.025) (found through PubMed; not read in full)
29. Hsiao ET, Robinovitch SN (1998). Common protective movements govern unexpected falls from standing height. Journal of
    Biomechanics 31(1). [10.1016/s0021-9290(97)00114-0](https://doi.org/10.1016/s0021-9290%2897%2900114-0) (found through PubMed; not read in full)
30. de Leva P (1996). Adjustments to Zatsiorsky-Seluyanov's segment inertia parameters. Journal of Biomechanics 29(9).
    [10.1016/0021-9290(95)00178-6](https://doi.org/10.1016/0021-9290%2895%2900178-6) (found through PubMed; not read in full)
31. Pennycuick CJ (1996). Wingbeat frequency of birds in steady cruising flight: new data and improved predictions. Journal of
    Experimental Biology 199(7). [10.1242/jeb.199.7.1613](https://doi.org/10.1242/jeb.199.7.1613) (not read in full)
32. Taylor GK, Nudds RL, Thomas ALR (2003). Flying and swimming animals cruise at a Strouhal number tuned for high power
    efficiency. Nature 425. [10.1038/nature02000](https://doi.org/10.1038/nature02000) (found through PubMed; not read in full)
33. Riskin DK, Bergou A, Breuer KS, Swartz SM (2012). Upstroke wing flexion and the inertial cost of bat flight. Proceedings
    of the Royal Society B 279. [10.1098/rspb.2012.0346](https://doi.org/10.1098/rspb.2012.0346) (found through PubMed; not read in full)
34. Hedenström A, Johansson LC (2015). Bat flight: aerodynamics, kinematics and flight morphology. Journal of Experimental
    Biology 218. [10.1242/jeb.031203](https://doi.org/10.1242/jeb.031203) (found through PubMed; not read in full)

35. VanSant AF (1988). Rising from a supine position to erect stance: description of adult movement and a developmental
    hypothesis. Physical Therapy 68(2). [10.1093/ptj/68.2.185](https://doi.org/10.1093/ptj/68.2.185) (found through PubMed; not read in full)
36. King LA, VanSant AF (1995). The effect of solid ankle-foot orthoses on movement patterns used in a supine-to-stand rising
    task. Physical Therapy 75(11). [10.1093/ptj/75.11.952](https://doi.org/10.1093/ptj/75.11.952) (found through PubMed; not read in full)
37. Burton E, Hill KD, Davey P, Ng YL, Williams SA (2023). The biomechanics of healthy older adults rising from the floor
    independently. International Journal of Environmental Research and Public Health 20(4).
    [10.3390/ijerph20043507](https://doi.org/10.3390/ijerph20043507) (found through PubMed; not read in full)
38. Schwickert L et al. (2016). Model development to study strategies of younger and older adults getting up from the floor.
    Aging Clinical and Experimental Research 28(2). [10.1007/s40520-015-0397-1](https://doi.org/10.1007/s40520-015-0397-1)
    (found through PubMed; not read in full)
39. Eng JJ, Winter DA, Patla AE (1994). Strategies for recovery from a trip in early and late swing during human walking.
    Experimental Brain Research 102(2), 339-349. [10.1007/BF00227520](https://doi.org/10.1007/BF00227520) (found through PubMed; not
    read in full)
40. Chen HC, Ashton-Miller JA, Alexander NB, Schultz AB (1991). Stepping over obstacles: gait patterns of healthy young and old
    adults. Journal of Gerontology 46(6), M196-203. [10.1093/geronj/46.6.m196](https://doi.org/10.1093/geronj/46.6.m196) (found
    through PubMed; not read in full)
41. Pavol MJ, Owings TM, Foley KT, Grabiner MD (2001). Mechanisms leading to a fall from an induced trip in healthy older adults.
    The Journals of Gerontology Series A 56(7), M428-437. [10.1093/gerona/56.7.m428](https://doi.org/10.1093/gerona/56.7.m428) (found
    through PubMed; not read in full)
42. Cham R, Redfern MS (2002). Changes in gait when anticipating slippery floors. Gait & Posture 15(2), 159-171.
    [10.1016/s0966-6362(01)00150-3](https://doi.org/10.1016/s0966-6362%2801%2900150-3) (found through PubMed; not read in full)

43. Bruening DA, Frimenko RE, Goodyear CD, Bowden DR, Fullenkamp AM (2015). Sex differences in whole body gait kinematics at
    preferred speeds. Gait & Posture. [10.1016/j.gaitpost.2014.12.011](https://doi.org/10.1016/j.gaitpost.2014.12.011) (found through
    PubMed; not read in full)
44. Smith LK, Lelas JL, Kerrigan DC (2002). Gender differences in pelvic motions and center of mass displacement during walking:
    stereotypes quantified. Journal of Women's Health & Gender-Based Medicine.
    [10.1089/15246090260137626](https://doi.org/10.1089/15246090260137626) (found through PubMed; not read in full)
45. Troje NF (2002). Decomposing biological motion: a framework for analysis and synthesis of human gait patterns. Journal of
    Vision 2(5). [10.1167/2.5.2](https://doi.org/10.1167/2.5.2) (found through PubMed; not read in full)
46. Mather G, Murdoch L (1994). Gender discrimination in biological motion displays based on dynamic cues. Proceedings of the
    Royal Society B. [10.1098/rspb.1994.0173](https://doi.org/10.1098/rspb.1994.0173) (as told in [47]; not read in full)
47. Bobbert MF, Lemmens MV, Groeneveld MJ (2023). Motion information plays only a secondary role in sex identification of walking
    persons in frontal view. Journal of Vision 23(2). [10.1167/jov.23.2.11](https://doi.org/10.1167/jov.23.2.11) (read as an automatic
    summary of its full text)
48. Satchell L et al. (2017). Evidence of Big Five and aggressive personalities in gait biomechanics. Journal of Nonverbal Behavior.
    [10.1007/s10919-016-0240-1](https://doi.org/10.1007/s10919-016-0240-1) (found through PubMed; its results read)
49. Ulman SM, Srinivasan D, Nussbaum MA (2022). Task demand and load carriage experience affect gait variability among military
    cadets. Scientific Reports. [10.1038/s41598-022-22881-y](https://doi.org/10.1038/s41598-022-22881-y) (found through PubMed; not
    read in full)
50. Birrell SA, Haslam RA (2008). The influence of rifle carriage on the kinetics of human gait. Ergonomics.
    [10.1080/00140130701811859](https://doi.org/10.1080/00140130701811859) (found through PubMed; not read in full)
51. Birrell SA, Hooper RH, Haslam RA (2007). The effect of military load carriage on ground reaction forces. Gait & Posture.
    [10.1016/j.gaitpost.2006.12.008](https://doi.org/10.1016/j.gaitpost.2006.12.008) (found through PubMed; not read in full)
52. Birrell SA, Haslam RA (2009). The effect of military load carriage on 3-D lower limb kinematics and spatiotemporal parameters.
    Ergonomics. [10.1080/00140130903003115](https://doi.org/10.1080/00140130903003115) (found through PubMed; not read in full)
53. Birrell SA, Haslam RA (2010). The effect of load distribution within military load carriage systems on the kinetics of human
    gait. Applied Ergonomics. [10.1016/j.apergo.2009.12.004](https://doi.org/10.1016/j.apergo.2009.12.004) (found through PubMed; not
    read in full)
54. Attwells RL, Birrell SA, Hooper RH, Mansfield NJ (2006). Influence of carrying heavy loads on soldiers' posture, movements and
    gait. Ergonomics. [10.1080/00140130600757237](https://doi.org/10.1080/00140130600757237) (found through PubMed; not read in full)
55. Fiolkowski P, Horodyski M, Bishop M, Williams M, Stylianou L (2006). Changes in gait kinematics and posture with the use of a
    front pack. Ergonomics. [10.1080/00140130600667444](https://doi.org/10.1080/00140130600667444) (found through PubMed; not read in full)
56. DeVita P, Hong D, Hamill J (1991). Effects of asymmetric load carrying on the biomechanics of walking. Journal of Biomechanics.
    [10.1016/0021-9290(91)90004-7](https://doi.org/10.1016/0021-9290%2891%2990004-7) (found through PubMed; not read in full)
57. Picatinny Arsenal (2001). Slides on recoil and its limits, Joint Services Small Arms Symposium.
    [ADA394564](https://apps.dtic.mil/sti/pdfs/ADA394564.pdf) (read as an automatic summary)
58. Smith JR (1991). An investigation of the ergonomics and biomechanics of rifle shooting from the standing position. MSc thesis,
    University of Cape Town. [11427/26629](http://hdl.handle.net/11427/26629) (read in part, as an automatic summary)
59. Hynčík L, Bońkowski T, Franc A, Kučera M, Nabavi A et al. (2026). A pilot study of rifle and head kinematics during 0.50 caliber rifle
    firing. Frontiers in Bioengineering and Biotechnology. [10.3389/fbioe.2026.1907502](https://doi.org/10.3389/fbioe.2026.1907502) (found
    through PubMed; not read in full)
60. Seeburrun T, Bustamante MC, Hartlen DC, Azar A, Ouellet S et al. (2024). Assessment of brain response in operators subject to recoil force
    from firing long-range rifles. Frontiers in Bioengineering and Biotechnology.
    [10.3389/fbioe.2024.1352387](https://doi.org/10.3389/fbioe.2024.1352387) (found through PubMed; not read in full)
61. Seeburrun T, Hartlen DC, Bustamante MC, St-Onge G, Ouellet S et al. (2026). Head kinematic measurements and finite element modeling of
    Canadian Armed Forces operators firing three long-range rifle configurations. Journal of Biomechanical Engineering.
    [10.1115/1.4071976](https://doi.org/10.1115/1.4071976) (found through PubMed; not read in full)
62. Harper WH, Ellis PH, Hanlon WE, Merkey RP (1996). The effects of recoil on shooter performance. ARL-TR-382.
    [ADA309794](https://apps.dtic.mil/sti/tr/pdf/ADA309794.pdf) (not read in full)
63. Currie (2019). Ask the instructor: stock contact. National Skeet Shooting Association. [web page](https://nssa-nsca.org/blog/2019/11/13/ask-the-instructor-stock-contact)
    (teaching, not measured)
64. US Army (2016 and later). Rifle and carbine. Training Circular 3-22.9. [pdf](https://irp.fas.org/doddir/army/tc3-22-9.pdf) (teaching; read in part)
65. Wan Din WR, Rambely AS (2012). A shooter's posture in handling a rifle. Proceedings of the 30th conference of the International Society of
    Biomechanics in Sports. [web page](https://ojs.ub.uni-konstanz.de/cpa/article/view/5344/4915) (read as an automatic account of its full text)
66. The Firing Line, a forum: [short shucking](https://orange.thefiringline.com/threads/short-shucking-is-it-the-guns-fault.384020) (one owner, two guns: a weak source)
67. Baker C (2020). How to use a pump-action shotgun. Lucky Gunner. [web page](https://www.luckygunner.com/lounge/how-to-use-a-pump-action-shotgun/?noamp=mobile) (teaching)
68. Baker C (2022). The shotgun violin reload. Lucky Gunner. [web page](https://www.luckygunner.com/lounge/the-shotgun-violin-reload/amp/) (teaching)
69. Merkert H (2019). A biomechanical analysis of technique training and freefight in HEMA. MSc thesis, Bielefeld University. [record](https://pub.uni-bielefeld.de/record/2937422)
    (not read in full: its record only)
70. Okumura M, Kijima A, Kadota K, Yokoyama K, Suzuki H et al. (2012). A critical interpersonal distance switches between two coordination modes in kendo
    matches. PLoS ONE. [10.1371/journal.pone.0051877](https://doi.org/10.1371/journal.pone.0051877) (found through PubMed)
71. Welch CM, Banks SA, Cook FF, Draovitch P (1995). Hitting a baseball: a biomechanical description. Journal of Orthopaedic and Sports Physical Therapy.
    [10.2519/jospt.1995.22.5.193](https://doi.org/10.2519/jospt.1995.22.5.193) (found through PubMed; not read in full)
72. Cheraghi M, Agha-Alinejad H, Arshi AR, Shirzad E (2014). Kinematics of straight right punch in boxing. Annals of Applied Sport Science.
    [10.18869/acadpub.aassjournal.2.2.39](https://doi.org/10.18869/acadpub.aassjournal.2.2.39) (read as an automatic account of its full text)
73. Chen TL-W, Wong DW-C, Wang Y, Ren S, Yan F, Zhang M (2017). Biomechanics of fencing sport: a scoping review. PLoS ONE.
    [10.1371/journal.pone.0171578](https://doi.org/10.1371/journal.pone.0171578) (found through PubMed; not read in full)
74. Cross R, Bower R (2006). Effects of swing-weight on swing speed and racket power. Journal of Sports Sciences.
    [10.1080/02640410500127876](https://doi.org/10.1080/02640410500127876) (not read in full)
75. Gutiérrez-Davila M, Rojas FJ, Gutiérrez-Cruz C, García C, Navarro E (2016). Time required to initiate a defensive reaction to direct and feint attacks in fencing. Journal of Applied
    Biomechanics 32(6), 548-552. [10.1123/jab.2015-0333](https://doi.org/10.1123/jab.2015-0333) (found through PubMed; not read in full)
76. Borysiuk Z, Markowska N, Konieczny M, Kręcisz K, Błaszczyszyn M et al. (2019). Flèche versus lunge as the optimal footwork technique in fencing. International Journal of Environmental
    Research and Public Health 16(13), 2315. [10.3390/ijerph16132315](https://doi.org/10.3390/ijerph16132315) (found through PubMed; not read in full)
77. Matsuzaki K, Nabeyama T, Arita Y, Ono S, Kizuka T (2026). Reaction strategies before and after the initiation of counterattacks in elite and sub-elite kendo athletes. Frontiers in Sports and
    Active Living 8, 1947221. [10.3389/fspor.2026.1947221](https://doi.org/10.3389/fspor.2026.1947221) (found through PubMed; not read in full)
78. Murase N (2026). Lower limb mechanics in kendo men and kote strikes. Sports Biomechanics 25(8), 1257-1268.
    [10.1080/14763141.2026.2632112](https://doi.org/10.1080/14763141.2026.2632112) (found through PubMed; not read in full)
79. Adamec J, Hofer P, Pittner S, Monticelli F, Graw M, Schöpfer J (2021). Biomechanical assessment of various punching techniques. International Journal of Legal Medicine 135(3), 853-859.
    [10.1007/s00414-020-02440-8](https://doi.org/10.1007/s00414-020-02440-8) (found through PubMed; not read in full)
80. Warming (about 2016), on trials with a replica of a round shield. Combat Archaeology. [pdf](https://combatarchaeology.org/wp-content/uploads/2014/10/CA-article-Experimental-archaeology-1.pdf) (one shield, one trial for each case: a
    weak source; read as an automatic account of its text)

Tools and models named: [Meshy's rigging page](https://docs.meshy.ai/), [UniRig](https://github.com/VAST-AI-Research/UniRig).
81. Murase N, Horiyama K, Sakurai S (2019). Kinematic analysis of men striking motions in 8 dan kendo player. Chukyo University.
    [pdf](https://chukyo-u.repo.nii.ac.jp/record/17647/files/2_%E7%A0%94%E7%A9%B6%E5%A0%B1%E5%91%8A_10%E6%9D%91%E7%80%AC-%E6%A1%9C%E4%BA%95.pdf) (read as an automatic account of its full text)
82. Naohara M, Ichikawa M, Yamagami S, Miyamoto K (1997). Analysis of foot stance and body sway in kendo. Research Journal of Budo 30(1), 1-14.
    [10.11214/budo1968.30.1_14](https://doi.org/10.11214/budo1968.30.1_14) (not read in full)
83. Toyama Ryu dojo, a table of 39 swords. [page](https://toyamaryu.org/SwordMeasurements.htm) (a club's list; the middle values are ours)
84. Longswords and their data. HROARR. [page](https://hroarr.com/longswords-and-their-data/) (an enthusiast's survey of about 61 swords)
85. Merkert H (2019). A biomechanical analysis of technique training and freefight in HEMA. MSc thesis, Bielefeld University. [record](https://pub.uni-bielefeld.de/record/2937422) (abstract only; not read in full)
86. All Japan Kendo Federation (2024). Iai: instructional considerations, in English by A. Watson.
    [pdf](https://kendoargentina.org/wp-content/uploads/2025/04/ZNKR-Iai-Instructional-Considerations-2024-ENG.pdf) (teaching; read as an automatic account)
87. Sigmund ain Ringeck, on the long sword, 15th century, in English by C. Trosclair. Wiktenauer. [page](https://wiktenauer.com/wiki/Sigmund_ain_Ringeck/Christian_Trosclair) (teaching)
88. Two accounts of the draw in iaido: [Budo notes, Mae](https://rickardvh.github.io/budo-notes/iaido/znkr/mae.html); [Hyoho, Tosa 4](https://www.hyoho.com/Tosa4.html) (teaching; read as an automatic account)
89. Kadono M (2026), 8th dan: footwork, a seminar. Kendo Jidai. [page](https://kendojidai.com/2026/03/30/intensive-ashi-sabaki-training-kadono-masato/) (teaching; read as an automatic account)
90. Akbaş A, Marszałek W, Brachman A, Juras G (2023). Influence of target width and distance on postural adjustments in a fencing lunge. Journal of Human Kinetics.
    [10.5114/jhk/161572](https://doi.org/10.5114/jhk/161572) (found through PubMed; read as an automatic account of its full text)
91. Petrič T, Simpson CS, Ude A, Ijspeert AJ (2017). Hammering does not fit Fitts' law. Frontiers in Computational Neuroscience. [10.3389/fncom.2017.00045](https://doi.org/10.3389/fncom.2017.00045) (read as an automatic account of its full text)
92. Chen YH, Chen YL (2018). An optimal effective working height for hammering tasks. Work. [10.3233/WOR-182791](https://doi.org/10.3233/WOR-182791) (not read in full)
93. Leventhal EL, Moore DC, Akelman E, Wolfe SW, Crisco JJ (2010). Carpal and forearm kinematics during a simulated hammering task. The Journal of Hand Surgery. [10.1016/j.jhsa.2010.04.021](https://doi.org/10.1016/j.jhsa.2010.04.021)
    (found through PubMed; read as an automatic account; positions held still, not a swing)
94. USDA Forest Service, an axe manual, chapter 11: using an axe. [pdf](https://www.fs.usda.gov/t-d/pubs/pdfpubs/pdf18232812P/Part11a_UsingAnAx.pdf) (teaching; read as an automatic account)
95. USDA Forest Service, Handtools for Trail Work: axes. [page](https://www.fs.usda.gov/t-d/pubs/htmlpubs/htm05232810/page05.htm) (teaching)
96. USDA Forest Service, Handtools for Trail Work: grubbing tools. [page](https://www.fs.usda.gov/t-d/pubs/htmlpubs/htm05232810/page06.htm) (teaching)
97. Widule CJ, Foley V, Demo G (1978). Dynamics of the axe swing. Ergonomics. [10.1080/00140137808931797](https://doi.org/10.1080/00140137808931797) (not read in full)
98. Canadian Centre for Occupational Health and Safety. Shovelling. [page](https://www.ccohs.ca/oshanswers/ergonomics/shovel.html) (advice)
99. McGorry RW, Dempsey PG, Leamon TB (2003). The effect of technique and shaft configuration in snow shoveling on physiologic, kinematic, kinetic and productivity variables. Applied Ergonomics.
    [10.1016/S0003-6870(03)00033-4](https://doi.org/10.1016/S0003-6870%2803%2900033-4) (not read in full)
100. Gibson SFF (1998). Constrained elastic surface nets: generating smooth surfaces from binary segmented data. MICCAI '98. [10.1007/BFb0056277](https://doi.org/10.1007/BFb0056277) (not read in full)
101. Garland M, Heckbert PS (1997). Surface simplification using quadric error metrics. SIGGRAPH '97. [10.1145/258734.258849](https://doi.org/10.1145/258734.258849) (not read in full)
102. Fritsch FN, Carlson RE (1980). Monotone piecewise cubic interpolation. SIAM Journal on Numerical Analysis. [10.1137/0717021](https://doi.org/10.1137/0717021) (not read in full)
103. Fritsch FN, Butland J (1984). A method for constructing local monotone piecewise cubic interpolants. SIAM Journal on Scientific and Statistical Computing. [10.1137/0905021](https://doi.org/10.1137/0905021) (not read in full)
104. Perlin K (1985). An image synthesizer. SIGGRAPH Computer Graphics. [10.1145/325165.325247](https://doi.org/10.1145/325165.325247) (not read in full)
105. Peachey DR (1985). Solid texturing of complex surfaces. SIGGRAPH '85. [10.1145/325334.325246](https://doi.org/10.1145/325334.325246) (not read in full)
106. Worley S (1996). A cellular texture basis function. SIGGRAPH '96. [10.1145/237170.237267](https://doi.org/10.1145/237170.237267) (not read in full)
107. Lévy B, Petitjean S, Ray N, Maillot J (2002). Least squares conformal maps for automatic texture atlas generation. ACM Transactions on Graphics. [10.1145/566654.566590](https://doi.org/10.1145/566654.566590) (not read in full)
108. Meijaard JP, Papadopoulos JM, Ruina A, Schwab AL (2007). Linearized dynamics equations for the balance and steer of a bicycle: a benchmark and review. Proceedings of the Royal Society A. [10.1098/rspa.2007.1857](https://doi.org/10.1098/rspa.2007.1857) (not read in full)
109. Kooijman JDG, Meijaard JP, Papadopoulos JM, Ruina A, Schwab AL (2011). A bicycle can be self-stable without gyroscopic or caster effects. Science. [10.1126/science.1201959](https://doi.org/10.1126/science.1201959) (not read in full)
110. Garman CMR, Sharpe SS, Frank TA, Fowler GF (2018). Motorcycle rider kinematics during low and high speed turning maneuvers. SAE Technical Paper. [10.4271/2018-01-0536](https://doi.org/10.4271/2018-01-0536) (not read in full)
111. Zhu S, Murakami S, Nishimura H (2012). Motion analysis of a motorcycle taking into account the rider's effects. Vehicle System Dynamics. [10.1080/00423114.2012.660166](https://doi.org/10.1080/00423114.2012.660166) (not read in full)
112. Merryman RFK (1997). The optokinetic cervical reflex (OKCR) in pilots of high-performance aircraft. AL/CF-TR-1997-0082, Armstrong Laboratory. [ADA329028](https://apps.dtic.mil/sti/pdfs/ADA329028.pdf) (read as an automatic account of its text)
113. Stewart MA, Pingali S, Newman DG (2021). Increasing altitude and the optokinetic cervical reflex. Aerospace Medicine and Human Performance. [10.3357/AMHP.5699.2021](https://doi.org/10.3357/AMHP.5699.2021) (not read in full)
114. Levy G, Flash T, Hochner B (2015). Arm coordination in octopus crawling involves unique motor control strategies. Current Biology. [10.1016/j.cub.2015.02.064](https://doi.org/10.1016/j.cub.2015.02.064) (not read in full; its summary and reports of it)
115. Usherwood JR, Bertram JEA (2003). Understanding brachiation: insight from a collisional perspective. Journal of Experimental Biology. [10.1242/jeb.00306](https://doi.org/10.1242/jeb.00306) (not read in full)
116. Bertram JEA (2004). New perspectives on brachiation mechanics. American Journal of Physical Anthropology. [10.1002/ajpa.20156](https://doi.org/10.1002/ajpa.20156) (not read in full)
117. Hanassy S, Botvinnik A, Flash T, Hochner B (2015). Stereotypical reaching movements of the octopus involve both bend propagation and arm elongation. Bioinspiration & Biomimetics. [10.1088/1748-3190/10/3/035001](https://doi.org/10.1088/1748-3190/10/3/035001) (not read in full)
118. Kier WM, van Leeuwen JL (1997). A kinematic analysis of tentacle extension in the squid Loligo pealei. Journal of Experimental Biology. [10.1242/jeb.200.1.41](https://doi.org/10.1242/jeb.200.1.41) (not read in full)
119. Kier WM, Smith KK (1985). Tongues, tentacles and trunks: the biomechanics of movement in muscular-hydrostats. Zoological Journal of the Linnean Society. [10.1111/j.1096-3642.1985.tb01178.x](https://doi.org/10.1111/j.1096-3642.1985.tb01178.x) (not read in full)
120. Kennedy EBL, Buresch KC, Boinapally P, Hanlon RT (2020). Octopus arms exhibit exceptional flexibility. Scientific Reports. [10.1038/s41598-020-77873-7](https://doi.org/10.1038/s41598-020-77873-7)
121. Kier WM, Smith AM (1990). The morphology and mechanics of octopus suckers. Biological Bulletin. [10.2307/1541971](https://doi.org/10.2307/1541971) (not read in full)
122. Astley HC (2012). Getting around when you're round: quantitative analysis of the locomotion of the blunt-spined brittle star, Ophiocoma echinata. Journal of Experimental Biology. [10.1242/jeb.068460](https://doi.org/10.1242/jeb.068460) (not read in full)
123. Lin H-T, Leisk GG, Trimmer B (2011). GoQBot: a caterpillar-inspired soft-bodied rolling robot. Bioinspiration & Biomimetics. [10.1088/1748-3182/6/2/026007](https://doi.org/10.1088/1748-3182/6/2/026007) (not read in full)
124. Kuroda S, Takagi S, Nakagaki T, Ueda T (2015). Allometry in Physarum plasmodium during free locomotion: size versus shape, speed and rhythm. Journal of Experimental Biology. [10.1242/jeb.124354](https://doi.org/10.1242/jeb.124354) (not read in full)
125. Pan Y-Y, Nara M, Löwemark L, Miguez-Salas O, Gunnarson B, Iizuka Y, Chen T-T, Dashtgard SE (2021). The 20-million-year old lair of an ambush-predatory worm preserved in northeast Taiwan. Scientific Reports 11:1174. [10.1038/s41598-020-79311-0](https://doi.org/10.1038/s41598-020-79311-0) (found through PubMed; not read in full)
126. Nakamura S, Mukai H, Tokuda M (2022). A trapdoor spider, Latouchia typica (Araneae: Halonoproctidae), uses vibrational cues as a trigger for predatory behavior. Invertebrate Biology. [10.1111/ivb.12388](https://doi.org/10.1111/ivb.12388) (not read in full)
127. Emson RH, Mladenov PV, Barrow K (1991). The feeding mechanism of the basket star Gorgonocephalus arcticus. Canadian Journal of Zoology. [10.1139/z91-070](https://doi.org/10.1139/z91-070) (not read in full)
128. Schwartz SA (2015). Creating procedural animation for the terrestrial locomotion of tentacled digital creatures. Thesis, Texas A&M University. [hdl 1969.1/155261](https://hdl.handle.net/1969.1/155261) (read as an automatic account of its text)
129. Nesher N, Levy G, Grasso FW, Hochner B (2014). Self-recognition mechanism between skin and suckers prevents octopus arms from interfering with each other. Current Biology. [10.1016/j.cub.2014.04.024](https://doi.org/10.1016/j.cub.2014.04.024) (not read in full)
