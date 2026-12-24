# Walking plan

Status: researched, measured and **steps 1 to 4 built** on 23 December 2026. Step 5 waits for the owner. Nobody has watched it in motion yet: see "How far to trust this".

Written like [game-plan.md](game-plan.md): one step per session, and "Working without a graphics card" and "Rules" there hold here too.

**The question:** what makes good walking and running for this game, and should it be procedural?

**The answer: half of it.** Keep the clips for the style, and let code fit them to the ground: how long a step is, how many there are, how much she bounces, where a foot stands, which way the legs go. That is what the big engines do, it costs next to nothing, and most of what it needs is already here. Neither fully procedural legs nor motion matching fit this game (see "What was compared").

## What came of it

Before and after, from `tools/checks/stride.mjs`, which was also run on the version before (cm unless it says otherwise; what slides is what moves along the ground less than 1.5 cm above it):

| | Before | Now |
|---|---|---|
| Her steps at 5.4 m/s | 2 a second | 3 a second |
| Her hips go up and down | 24 | 10 |
| Both feet in the air | 79% of the time | 50% |
| Feet slide at full speed, for each metre | 1.9 | .2 |
| In a curve | 3.8 | .2 |
| In the first .4 s of a start, the worst of four directions | 116 | 2 |
| In a stop, the worst of 60 moments | 151 | 7 |
| In an about-turn, the same | 178 | 7 |
| In a turn to the side, the same | 100 | 2 |
| A thrall's good foot, for each metre | 22 | 0 |

The path she takes is the same to the micrometre. It costs about .02 ms for her and a frame on the machine the checks ran on, and nothing while she stands.

## What was wrong

Measured in the running game, in the test room, before anything was built (in another way than above, so the numbers differ):

| | Now | People | |
|---|---|---|---|
| Her steps at 5.4 m/s | 1.75 a second, 3.1 m each | about 3 a second, so 1.8 m each | **She bounds as if on the moon** |
| Her hips go up and down | 24 cm | about 8 cm | The same thing. From the game's camera this is what one sees most |
| Feet over the ground while they stand, running steadily | 2 cm per metre | 0 | Good already |
| Both feet in the air | 67% of the time | about 30% | Part of the same leap |
| The same sliding in the first .4 s of a start | 40 cm | 0 | She glides off before her legs have begun |
| The same in the .5 s of a stop | 42 cm | 0 | She glides to a halt |
| The same in an about-turn | 26 cm | 0 | Her body spins over her feet |
| A thrall's good foot | 22 cm per metre | 0 | His clip walks at 1.07 m/s and is played as if it were .8. At 1.0 it is 11 cm |

The values for people: about 2.9 steps a second at 12 km/h, rising slowly with speed ([running patterns across speeds](https://www.researchgate.net/publication/362093938_Examination_of_running_pattern_consistency_across_speeds)), and a bounce of 7.7 cm that hardly depends on speed ([Malisoux and others, 2023](https://journals.sagepub.com/doi/10.1177/23259671231204629)). She runs at 19 km/h, a little beyond what those measured.

Two more things follow from how the game is played:

- **She never walks.** The keys know only standing and 5.4 m/s, and at most a fifth of a second lies between. For her, "good walking" means a good run, and good starts, stops and turns. Thralls do walk.
- **She always looks where she runs.** So there is no walking sideways or backwards, and none is needed until she can fight while moving away from somebody.

## What was compared

| Way | What it is | For this game |
|---|---|---|
| **Clips, fitted by code** | One run clip; code makes the steps longer or shorter, and turns the legs. Unreal calls it [pose warping](https://dev.epicgames.com/documentation/en-us/unreal-engine/pose-warping-in-unreal-engine) | **Yes.** Keeps the style, works with the clips we have |
| **Starts and stops by distance** | The clip runs by how far she still has to go, not by the clock ([Lyra, Unreal's example game](https://www.unrealengine.com/tech-blog/adapting-lyra-animation-to-your-ue5-game)) | **The idea, yes.** Our free clips have no start or stop, so ours are made in code |
| **Foot lock** | A standing foot is held where it came down, and let go once it is too far away ([Holden](https://theorangeduck.com/page/code-vs-data-driven-displacement), [his code](https://github.com/orangeduck/Motion-Matching/blob/main/controller.cpp)) | **Yes**, after the fitting, for what is left |
| **A few poses and springs** | Overgrowth moves its characters with [13 poses](https://techarthub.com/first-do-no-harm-to-the-gameplay/) and a wheel that turns with the ground ([David Rosen, GDC 2014](https://gdcvault.com/play/1020049/Animation-Bootcamp-An-Indie-Approach)) | **The wheel, yes; the poses, no.** Somebody has to draw good poses, and an agent without eyes for it will not. The clip is the better source |
| **Clips measured by code** | Unity's old [Locomotion System](https://runevision.com/tech/locomotion/) finds out by itself how fast each clip walks and when its feet are down | **Yes, as a tool:** that would have caught the thralls' .8 |
| **Motion matching** | Many times a second, picks the best moment out of many minutes of recorded motion | **No.** We have three clips. It needs recordings of starts, turns and stops, a large download, and a new look for everything else |
| **Neural networks** | [Phase-functioned networks](https://www.ipab.inf.ed.ac.uk/cgvu/phasefunction.pdf) and their successors | **No.** The same need for recordings, plus a network to train. Hard to keep exactly repeatable |
| **Legs from nothing but rules** | Feet step whenever they are too far from the body | **No.** Right for spiders and robots. On people it looks like a puppet |

Path of Exile 2 itself: nothing was found in which its makers explain how their legs work. Only that how fast somebody moves decides [between walking, running and sprinting](https://www.poewiki.net/wiki/POE2).

A limit to know: Lyra's authors advise changing speed and length of steps by [no more than 15 to 20%](https://www.unrealengine.com/tech-blog/adapting-lyra-animation-to-your-ue5-game), or it starts to look wrong. **We need about 40%**, because the clip itself jumps too far. So it was tried before being recommended.

## Tried

A throwaway version of step 1 on her run, 40 lines, not in the repository:

| At 5.4 m/s | Now | Fitted |
|---|---|---|
| Steps | 1.75 a second, 3.1 m each | 3.0 a second, 1.8 m each |
| Hips up and down | 24 cm | 10 cm |
| Feet over the ground | 2.2 cm per metre | 2.6 cm per metre |
| Knee, most in one step of 1/120 s | 6.5 cm | 5.3 cm |

Drawn from the side, the long hanging leap is gone and she runs. **Two things it does not solve yet**, both part of step 1:

- Both feet are still off the ground 64% of the time (67% now). Runners at 12 km/h are at about 30%. The clip has to go slower while a foot stands and faster while both are in the air.
- Her back leg hardly stretches when it pushes off, so she looks a little crouched. Shorten the way in front of her more than the way behind her.

## Steps

| | Step | Needs | Size | Status |
|---|---|---|---|---|
| 1 | [Steps that fit](#step-1-steps-that-fit) | nothing | one session | **built** |
| 2 | [Starts, stops and turns](#step-2-starts-stops-and-turns) | 1 | one session, the hardest | **built** |
| 3 | [Feet that hold](#step-3-feet-that-hold) | 1, better after 2 | half a session | **built** |
| 4 | [Weight](#step-4-weight) | 1 | half a session | **built** |
| 5 | [Legs one way, eyes another](#step-5-legs-one-way-eyes-another) | 1, 3 | one session | needs a decision |


### Step 1: steps that fit

**Goal:** she runs instead of bounding, and thralls stop skating.

1. `tools/measure-clips.mjs`: how fast each walking clip really goes, from the foot that stands, and how high its hips are on average. Written to a small file which `Actor` reads instead of `runSpeed` 6.45 and .8.
2. A new `src/game/stride.ts` with the numbers to tune: steps per second by speed (2.9 at 5.4 m/s), how much of the bounce is left (.4), how much of the lift (.8).
3. `locomotion()` turns the clip by steps per second, and what is missing or too much goes into the length of a step.
4. The clip's own time is stretched while a foot stands and squeezed while both are in the air.
5. Before `ground()`: move each foot towards or away from the hips along her way, lower the hips, and let `Rig.ik` do the legs. Only while she runs, and faded with `runW`, so that blows and skills never see it.
6. The same for thralls, with their own real speed.

**Done when** (`tools/checks/stride.mjs`)

- at 5.4 m/s: 2.7 to 3.2 steps a second, hips at most 12 cm up and down, both feet in the air at most half of the time
- feet slide at most 3 cm per metre at full speed; a thrall's good foot at most 12
- no joint moves further in one step than it does today, also on the way into and out of a blow
- `bodies` still passes: her steps are heard when her feet come down
- it costs under .05 ms per character and frame, and nothing while standing

**Look at:** the game's own camera, not only from the side. The cloak now gets three knocks a second instead of two.

**Built.** All numbers to tune are at the top of `src/game/stride.ts`: `HERS`, `THEIRS`, `WEIGHT` and `OWN`. What turned out differently:

- There is no `tools/measure-clips.mjs` and no file of numbers. The game measures a walking clip itself when it loads, so a new clip needs nothing.
- A thrall who is only pushed moves as before. Letting him take a step looked like the obvious thing to do, but it changes how the dead fall and what comes off them, and all that was tuned without it.
- Her steps are heard within 8 ms of her feet touching the ground now (17 before): her legs know when that is.
- Steps 1 to 3 became one thing. A foot either stands, and then it does not move at all, or it is on its way to where it will stand next. Nothing has to be put right afterwards.
- The feet come down a little earlier and leave a little later than in the clip (`hold`). Stretching the clip's time alone squeezed the rest so much that her knees jumped.
- A leg gets slower and slower the closer it is to its full length. Otherwise the knee snaps.
- No joint moves further in one step than before (at most .1 cm more, in a stop and in a blow). But a foot that really stands comes to a stop when it lands, so what it moves changes by 5 cm from one step to the next where it was 4, and 7.4 where it was 4.2 when she turns to the side.

### Step 2: starts, stops and turns

**Goal:** she pushes off and brakes, instead of gliding. The controls stay exactly as quick as they are: **the picture follows the movement, never the other way round.**

- **Start:** the clip begins at the moment one foot pushes off, not wherever it happened to be. The first two steps are short and quick.
- **Stop:** where she will come to rest is known the moment the key is let go (her speed falls at a fixed rate). One foot goes there in one arc and stays, the other closes up. The hips dip and come back.
- **About-turn** (more than 120°): the front foot stays and she turns over it, .1 to .15 s, with her speed unchanged.
- A blow, a roll or a skill may cut into any of these at any moment.

**Done when** feet slide less than 10 cm in the first .4 s and less than 10 cm in a stop (40 and 42 today), her path is bit for bit the same as before, and no joint jumps for any key pressed at any moment (tried at every 1/60 s of all three).

**Built.** What turned out differently:

- While she pushes off, the clip goes on by how far she has got from the foot that pushes, not by the clock. That is what brought starts and about-turns down.
- In a stop there are two arcs, one after the other. A foot that was about to land lands first.
- Changing from standing to running and back is a spring now. Before, its speed jumped.
- Everything that is moved after the clips (lean, legs, head) now counts as what she looked like when the next motion begins. Before, a blow right after a start made her head jump by 3 to 5 cm.

**Changed later: how she stops and stands** (`src/game/poise.ts`, `tools/checks/stance.mjs`). The clip she stood in was a deep fencer's squat. In a stop her feet came together under her while she sat down into it, and then one leg stepped back to reach its place.

- There are two stances now, at ease and on her guard, each with the left or the right foot ahead. On her guard: a living thrall within 7 m (until he is 8.5 m away), or 3.5 s after a fight.
- In a stop the foot that is on its way forward catches her and is the one ahead. The other one closes up. Two steps at any moment, and neither of them backwards. Only if the other foot would have to step back for that, it is the one ahead.
- A foot that swings past its place comes back to it in the air and only then comes down.
- She also steps when she changes her stance, and out of a blow, a skill or a fall. Before, her feet slid there.
- The stances differ in how her hips are turned, so a throw takes that out of her shoulders (`Poise.hips`). Otherwise the knife flies from somewhere else in each of them.

### Step 3: feet that hold

A standing foot is held where it came down. It is let go when the clip lifts it, or when it is more than about 12 cm from where it should be, and then finds its way back within .1 s, the same way `Inertializer` does it. For thralls only the good foot; the other one is meant to drag.

**Done when** what still slides is under 1 cm per metre for her at any constant speed and in a curve, and a leg is never fully stretched.

**Built**, as part of step 1. A foot is let go when her leg is too short for it, not at 12 cm.

### Step 4: weight

- She leans into curves (she has only the lean forwards and back), and her head looks where she is going a moment before her body does.
- The hips turn against the shoulders a little more. The left hand, which has nothing to do, swings a little less.
- Every thrall walks a little differently: limps on the left or on the right, bent more or less, by his number.

**Done when** eight thralls side by side never move alike, and none of it is there when nobody moves.

**Built** (`tools/checks/weight.mjs`). She leans about 7° in a steady curve and 14° at most, and her head is ahead of her body by up to 45°. If she turns right around, her head waits until there is a side to look to. Thralls with an odd number limp on the other leg; that is the same clip mirrored when the game loads.

### Step 5: legs one way, eyes another

Only needed if she is to **fight while walking**: to strike or throw while backing away, as in Path of Exile 2. Then her hips turn up to about 60° towards where she runs, her back turns against that, and beyond that she runs backwards.

The free clips have no sideways and no backwards. The larger version of the same library advertises [movement in eight directions](https://quaternius.itch.io/universal-animation-library) from $9.99, under the same free licence (CC0), so it could go into this repository.

**This changes how the game plays, not only how it looks,** so it needs the owner first.

## Found on the way

In a blow her hips were pushed 13 cm backwards instead of being lifted by as much: `raise()` moved them along the wrong axis, and she sat in a deep squat while she struck. She stands up into a blow now, and goes down for one at somebody on the ground. If blows look too upright, turn `lift` in `src/game/slash.ts`.

## Risks

| Risk | What we do about it |
|---|---|
| 40% shorter steps look like tripping | It is one number. In between lies 2.6 steps a second and 2.2 m, with the hips at 11 cm |
| Less bounce, less energy | The same: `bounce` is one number. Try .4, .6 and .8 side by side |
| The knee snaps when a leg is nearly straight | Lower the hips a little instead of stretching, and check it |
| It fights with what already moves feet (`raise`, `ground`, the lost legs of thralls) | It runs before them and only while running. A thrall who has lost a leg does not get it |

## For the owner

1. **Look at it and say what is wrong with it.** Steps 1 to 4 are built.
2. **Should she be able to strike while walking away?** (Step 5.) Default: no.
3. **Do you want to buy the larger clip library for about $10?** Only useful with step 5. Default: no.

## How far to trust this

The measurements are from this game and can be repeated. **Of the articles only the search results could be read, not the pages themselves:** this environment does not reach those sites. What the table says about them is what the search quoted. **Nothing was looked at in motion by a person:** poses were checked as single pictures and movement as numbers. If it looks wrong, turn these first: `steps` (fewer is calmer), `bounce` (more is livelier), `WEIGHT.curve`, `WEIGHT.look`.
