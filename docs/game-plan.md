# Game plan: skills, running to the target, collapsing bodies

Written for coding agents that start from a fresh clone, on a machine without a graphics card. Each task below can be done on its own from this file. Do one task per session and per pull request.

| | Task | Needs | Can run beside | Status |
|---|---|---|---|---|
| 1 | [Foundation for skills](#task-1-foundation-for-skills) | nothing | nothing: do it alone | built |
| 2 | [Knife throw](#task-2-knife-throw-right-mouse-button) | 1 | 3, 4, 5, 6 | built |
| 3 | [Shadow Step](#task-3-shadow-step-space) | 1 | 2, 4, 5, 6 | built |
| 4 | [Running to the target](#task-4-running-to-the-target) | 1 | 2, 3, 5, 6 | built |
| 5 | [Bodies that collapse](#task-5-bodies-that-collapse) | 1 | 2, 3, 4, 6 | built |
| 6 | [Thousand Cuts](#task-6-thousand-cuts-r) | 1 | 2, 3, 4, 5 | built |
| 7 | [Thralls that fight back](#task-7-thralls-that-fight-back) | 3 | | built |
| 8 | [Losing limbs while alive](#task-8-losing-limbs-while-alive) | 5, 7 | | built |

**Before you start:** if a task your task needs is not in `main` yet, stop and say so. Do not build it yourself.

**When you finish:** set your row to "built", and add a short **Built** note under your task saying what turned out differently, like the ones in [dismemberment-plan.md](dismemberment-plan.md). Update the controls in [README.md](../README.md) and in `src/settings.ts`.

## The game

A browser action RPG in three.js, dark fantasy, with Path of Exile 2 as the model for looks and movement. It is a demo of **looks and animation**: one class, an assassin with two daggers, in a moonlit castle (chapel, bridge, graveyard) with eight thralls. Movement that looks right matters more than features.

She has two attacks today. **Impale** (Q) throws a dagger, teleports behind the target and comes out cutting. The **basic attack** (left button) is three blows; the killing one cuts the thrall apart along the path of the blade.

## Working without a graphics card

The tools notice that there is none. They then run the game without drawing it, or let the processor draw. All of this was tried on four cores with Node 22 and no graphics card.

```bash
npm ci
npm run typecheck
npm run check:slice                 # the slicer, about 30 s
node tools/check.mjs                # everything else, about 3 minutes
node tools/check.mjs slash falling  # only these files from tools/checks/
npm run build
```

- **`node tools/check.mjs` can take longer than three minutes.** Give it a timeout of 10 minutes or run it in the background. While you work, run only the subjects you touch; run all of them before you finish.
- The tools start the dev server themselves, and stop it again.
- They use the Chrome in `CHROME_PATH`, otherwise Playwright's own (`npx playwright install chromium`).
- Checks that depend on speed print `SKIP`. You cannot measure frame rate here. Follow the budget below, and say in the pull request that speed still has to be tried on a real machine.

**Look at your work.** `tools/shots.mjs` draws frame sheets into `.shots/`, about 40 s each without a graphics card. Open them as images and look closely.

```bash
node tools/shots.mjs '[{"out":"a","view":"close","t":[0.1,0.2,0.3,0.4],"cols":4,"w":480,"h":300}]'
node tools/shots.mjs '[{"out":"b","q":"&look=castle","t":[0],"js":"lab.ui.setMode(\"play\"); lab.world.attack(lab.enemies[0].pos); lab.step(20)"}]'
```

`view` is `game`, `close`, `side` or `back`. `js` runs on the page after each seek. `window.lab` (end of `src/main.ts`) gives you the world, the hero, the enemies, `seek(t)` and `step(n)`.

Without a graphics card the game uses WebGL, which is also what the owner plays on (Firefox). With one, the checks use WebGPU. Your code must work on both.

## Where things are

| Place | What |
|---|---|
| `src/main.ts` | Setup, cameras, input, the frame loop, going from place to place, the warm-up while loading |
| `src/Ahead.ts` | Makes the next places ready while she is still in this one |
| `src/looks/Scenery.ts` | Every place there is, and the one set of lamps, fog and sky they share |
| `src/fx/Picture.ts` | Everything that happens to the picture after it is drawn |
| `index.html`, `src/style.css` | Everything on the page that is not the picture |
| `src/Lab.ts` | The workbench of the test room with its three modes: Timeline, Free play, Cut |
| `src/Menu.ts`, `src/settings.ts` | The main menu, the one behind Esc, and what can be set |
| `src/story/`, `src/Talk.ts`, `src/Caption.ts` | The story, one file per place; what is said to her, and what is called out |
| `src/game/World.ts` | The simulation: one step, hits, particles, freeze and shake |
| `src/game/Assassin.ts`, `Enemy.ts`, `Actor.ts` | The characters. `Actor` has what both share: running, blending, posing |
| `src/game/stride.ts` | Legs: steps that fit the ground, starts, stops and turns, and the numbers of how everybody walks |
| `src/game/stances.ts`, `poise.ts` | How the heroine stands: the stances as plain numbers, and when she is in which, how she gets there and what she does to pass the time |
| `src/game/feet.ts` | When a foot comes down or is dragged. For now only to be heard |
| `src/game/slash.ts`, `impale.ts`, `skill.ts` | Timing and feel of the attacks, as plain numbers |
| `src/game/fight.ts`, `fall.ts`, `limbs.ts` | How thralls fight, what happens when she has no health left, which limb comes off when |
| `src/game/Target.ts`, `Level.ts` | Who she is after. Where she can stand (`solve` slides her out of obstacles) |
| `src/anim/pose.ts`, `Rig.ts` | Sampling and blending clips, smoothing changes (`Inertializer`), inverse kinematics |
| `src/anim/stances.ts` | Makes a clip out of a few numbers: where hips, feet and hands are, which way chest, head and blades look |
| `src/gore/` | Slicing, wounds, loose pieces, physics, blood |
| `src/fx/` | Particles, weapon trails, hip cloth, hair, feather mantle, outline, materials |
| `src/sound/` | What can be heard: `sounds.ts` is the table to tune, `Sound.ts` plays it, `place.ts` is wind, fires and echo |
| `src/quality.ts` | What each quality level may cost |
| `tools/checks/` | One file per subject. Add your own file; the format is at the top of `tools/check.mjs` |

**Clips that are loaded** (`public/assets/enemy_and_clips.glb`, 65 bones, seconds):
Crouch_Idle_Loop 2.93, Death01 2.40, Hit_Chest .33, Hit_Head .43, Hit_Knockback .83, Idle_Loop 2.50, Jog_Fwd_Loop .93, LayToIdle 1.53, Melee_Hook .47, Melee_Hook_Rec .60, NinjaJump_Start .97, NinjaJump_Land 1.27, OverhandThrow 1.33, Punch_Cross 1.00, Roll 1.47, Sprint_Loop .67, Sword_Attack 1.53, Sword_Dash 1.57, Sword_Idle 1.67, Sword_Regular_A .43, Sword_Regular_B .53, Sword_Regular_B_Rec 1.03, Sword_Regular_C 2.00, Swim_Fwd_Loop 1.33, Walk_Loop 1.33, Zombie_Idle_Loop 1.33, Zombie_Scratch 1.80, Zombie_Walk_Fwd_Loop 1.33.
No clip moves the character: `pos` does that. More clips are in `assets-src/quaternius/` (`Slide_Start`, `Slide_Loop`, `Slide_Exit`, `Sword_Heavy_Combo`, `Jump_*`, `Spell_Simple_*` and others). To use one, add its name to `tools/pack-assets.mjs` and run that.

## Rules

**The same input always gives the same game.** The world moves in fixed steps of 1/120 s. `seek(t)` resets everything and plays forward again, and the checks compare the results.

- No `Math.random`, no clock, nothing that depends on the frame rate or the window inside a step. Use a seeded generator of your own, like `r()` in `World.ts`.
- Everything you add goes back to its start in `World.reset()`. Go through lists in a fixed order.

**Movement**

- No joint may jump. When the motion changes, call `enter(mode, halflife)`, and the inertializer absorbs the difference. Anything added after `commit` (leaning, lifting, twisting) needs its own smooth way in and out.
- She never stands still between two actions, and running can cut short everything after its hit.
- Blades and hands stay more than 10 cm from her head and body, and feet stay above -3 cm.
- `tools/checks/timeline.mjs`, `impale.mjs` and `slash.mjs` measure all of this. Reuse their code for your skill.

**Cost**

- The game runs at 8 to 10 ms per frame at 1080p on the owner's laptop, and has to stay under 16. A new skill may add 0.5 ms while it is used, and nothing otherwise.
- No extra full-screen passes. Many small things are one `InstancedMesh`.
- Physics stays under 1 ms per frame. One cut takes 10 to 20 ms, so there is never more than one per step, and only while the picture stands still.
- **Everything is in the scene from the start,** hidden. While loading, `main.ts` draws the whole scene once with nothing hidden, so that no shader is built in the middle of a fight. An `InstancedMesh` with `count` 0 is missed by that: give it one instance there and clear it again afterwards, the way `stains.splash` is handled.

**Materials** are written in TSL (three.js node materials) only: no raw WGSL or GLSL, no compute shaders. three.js draws a scene at most once per browser frame, so wait for `requestAnimationFrame` between two pictures. Texture rows read back from WebGL come bottom first.

**Code style:** small, plain, few comments, and those say why. No new dependencies without a good reason. No em dashes in comments or docs.

### Places

There is one loading screen, at the start. After that `travel()` in `main.ts` goes from place to place in the same page: dark, `leave()`, `arrive()`, light. It takes about 0.3 s, because everything has been made ready before (`src/Ahead.ts`): files are fetched and stones built during the first loading, and then textures, shaders and one unseen drawing of everything follow a little at a time between the pictures of the game. What a chapter needs comes first (`needs()` in `main.ts`: its places, its people, the things they hold), then what the same people look like once they are cut, and in wet ground, and then the next chapter. Whoever is faster than that waits in the dark, only for what the chapter needs, and sees *Loading* after 0.4 s. In Firefox it takes about a minute and a half until everything is there.

Nearly all of a loading screen was shaders, so the number of different shaders is what counts:

- **A place brings no lamp of its own.** Another set of lamps means that every shader is built anew. All places share those in `Scenery`, and only change their numbers. Fires are spots in the list of a `Fire`; the nearest ones get one of the few real lamps. Only the plain test room is lit differently, which is why the way there takes a moment longer.
- **A number or a colour that differs between two surfaces is a uniform** (`num()` and `rgb()` in `src/fx/numbers.ts`), never written into the shader. Two stones that differ in roughness are then one shader and not two.
- **What a place puts into the world goes into `world.here`.** It is thrown away when she leaves, with its shapes. Materials are thrown away only with `userData.own = true`, everything else is kept for the next time.
- **What a place changes about the world is put back** in `World.leave()`. If a chapter can change something new, it is reset there too.
- **Firefox on Linux builds one shader after the other** and stops the page for each. `src/fx/meanwhile.ts` gets around the stopping. It is still the slowest of the browsers, so measure there.
- A new chapter lists its `people` and `places`. Something new that people hold goes into `THINGS` in `cast.ts`.

`tools/checks/travel.mjs` compares a place she has travelled to with the same place as the first one of the page, down to the last joint, and looks for anything that is left behind. `ready.mjs` needs a graphics card: it goes through the whole story, uses every skill and cuts one of everybody in two, and fails if a single shader is built after the preparation.

---

## Task 1: foundation for skills

**Goal:** a skill is one new file plus one line, so tasks 2 to 6 can be built side by side. Nothing about how the game plays changes, apart from the skill bar and the pause key.

### Step A: break up the long lines
Many lines are hundreds of characters long, so two branches that touch the same function always collide. Format these files, in a commit of its own:

```bash
npx --yes prettier@3 --print-width 140 --single-quote --arrow-parens avoid --write src/main.ts src/Lab.ts src/CutMode.ts src/game/*.ts src/gore/*.ts src/fx/*.ts tools/checks/*.mjs
```

Put the same settings into `.prettierrc.json`. This must not change the game: `npm run build` gives byte-identical files in `dist/assets/` before and after (this was tried and holds). Check that and say so in the commit message.

### Step B: slots
Create `src/game/skills/slot.ts`, with one file per skill beside it and an `index.ts` that lists them.

```ts
/** Where the cursor is, and who is outlined. */
export interface Aim { at: Vector3; who: Enemy | null }

/** Charges that come back one after another. */
export class Pool {
  left: number; /** 0..1 of the way to the next charge */ get fill(): number;
  constructor(readonly most: number, readonly per: number); // charges, seconds per charge. per 0: always full
  spend(): boolean; step(dt: number): void; reset(): void;
}

export interface Slot {
  readonly id: string; readonly name: string; readonly key: string; // KeyboardEvent.code, or 'Mouse2'
  readonly repeat: boolean; // holding the key goes on using it
  readonly pool: Pool;
  use(w: World, aim: Aim): boolean; // false: not possible right now
  step(w: World, dt: number): void; // every step, whether it is in use or not
  reset(): void;
  readonly demo: Demo; // what the Timeline shows
}
/** Called before every step with its number, so it can press things at set times. */
export interface Demo { length: number; play(w: World, step: number): void }
```

- `World` gets `skills: Slot[]`. `World.press(id, aim)` remembers the request and tries it on every step until it works or 0.2 s have passed. The newest request wins. Charges are spent only when `use` succeeds.
- Recharging uses real steps, so it goes on during the freeze of a hit.
- Move Impale into a slot (key `KeyQ`, no cooldown, `new Pool(1, 0)`). It keeps its numbers in `impale.ts` and its place in the Timeline, and the target it takes afterwards.

### Step C: what a skill can do with her
In `Assassin.ts`:

```ts
/** Takes over her whole body for a while. */
export interface Act {
  readonly name: string;
  step(h: Assassin, dt: number): boolean; // sets h.pose and moves her; false once it is over
  free: boolean; // running or another skill may end it now
  safe: boolean; // nothing can hurt her
  end?(h: Assassin): void; // also when it is cut short
}
/** Lies over whatever the rest of her does: a throw while running. */
export interface Layer { step(h: Assassin, dt: number): boolean } // changes h.pose; false once it is over
```

- `h.act` comes after Impale's cast and before the blows in `Assassin.step`. `h.perform(act)` ends the blow or act before it.
- `h.over` is applied to `h.pose` just before `commit`.
- `h.busy` is true while Impale's cast, an act that is not `free`, or a blow before its `free` time runs. `h.safe` is true during an act that says so, and during the cast.
- Clicking during an act is remembered as it is during Impale's throw today. When the act ends, the blow follows. `perform` takes an optional number for which blow that is.

In `Enemy.ts`, bring the two ways of hitting him together in `hit(h: Hit): boolean` (direction, damage, knock, bend, which flinch clip, optional debuff). It returns true if he dies. `hitSlash` and `hitDagger` become thin wrappers or disappear.

In `Pieces.ts`, add `bone(of: Enemy | Loose, i: number, out: Matrix4)`: where bone `i` of a thrall or of a loose piece is now. Today that is the frozen bone moved by the piece's `group`. `Bleed.ts` uses it for its wounds. Task 2 uses it for knives, and task 5 changes only this one function.

### Step D: keys, bar, Timeline
- Space no longer pauses in Free play, where task 3 needs it. **P** pauses in every mode, and Space still pauses in Timeline and Cut. Update the button's `title`.
- The right mouse button works like a key named `Mouse2`. No context menu over the canvas in Free play.
- `castAtCursor` becomes general: every slot's key calls `world.press` with the cursor and `target.now`. Slots with `repeat` are pressed again on every step while held.
- **Skill bar:** plain HTML above the bottom panel, centred, only in Free play. One 46 px square per slot with a simple inline SVG drawing, the key in the corner, a dark sweep that shows the recharge, and dots for charges when there is more than one. Colours from the variables in `index.html`. It dims while the skill cannot be used. Update it once per frame, and touch the page only when a value changed.
- **Timeline:** a row of buttons picks which slot is shown, also through `?skill=<id>`. `seek`, `advance` and `record` in `main.ts` then use its `demo` instead of the fixed Impale. The Combo box stays for Impale. This is what makes scrubbing and `shots.mjs` work for every new skill: `"q":"&skill=knives"`.

**Done when**
- All existing checks pass unchanged, apart from renamed calls.
- New `tools/checks/skills.mjs`: a pool of 5 with 2 s each is empty after five uses, has one charge after 2 s and all five after 10 s; a press 0.15 s before it is possible still counts and one 0.3 s before does not; resetting refills it; P pauses in Free play and Space does not.
- `?skill=impale` in the Timeline looks exactly as before.

**Built.** `tools/checks/skills.mjs` checks it. Impale on the Timeline was compared with the version before in the castle at 14 moments: the same to the last bit, except flying drops, which now start from a bone and differ by a billionth of a metre. What turned out differently:
- **A slot has a few more things:** `icon` for the bar, `can` (whether the key would do something now: the bar dims it, `use` starts with it), `init` (puts its meshes into the scene once), `sync` (before drawing) and `marks` (which events get a name on the Timeline).
- **`World.onTake`:** a skill says with it who her target is from now on. That was in `main.ts` for Impale.
- **`h.bound`** is true during an act that is not `free`, and `h.lay(layer)` puts a layer over her or takes it away. `Act` and `Layer` can both have an `end`.
- **Clicks during an act** decide whom they are for when the act ends, because she has moved by then.
- **The mouse** uses `mousedown` and `mouseup`: pointer events say nothing about a second button while the first is held.
- **Warm-up:** empty `InstancedMesh`es get one instance there by themselves.
- In Cut mode, R still puts the thralls back together, and only WASD and Q leave for Free play.

---

## Task 2: knife throw (right mouse button)

**Goal:** five knives, thrown as fast as you can click, on the run, without breaking her stride. File: `src/game/skills/knives.ts`.

| | |
|---|---|
| Charges | 5, one comes back every 2 s, one after another |
| Between two throws | 0.18 s. Holding the button goes on until none are left |
| Damage | 30, times 1.35 on an open wound. Does not open one |
| Speed, range | 26 m/s in a straight line, 14 m |
| Hit | small flinch, knock .5, camera shake .012, no freeze: freezing would make the series stutter |

**The throw**
- It is a `Layer`: legs, hips and running go on underneath. Mask by bone: `spine_01` .3, `spine_02` .6, `spine_03`, right clavicle, arm and hand 1, neck and head .5, left arm .5, all others 0. The entry for the pelvis (index of `pelvis` in `bank.index`) must be 0, or her hips jump: `blend` also moves the hips by `mask[1]`.
- Clip `OverhandThrow`. Measured in the clip: arm furthest back at .24, high and coming forward at .32, arm thrown at .40, settled at .56. Go from .24 to .37 in .06 s, let the knife go there, then .37 to .56 in .12 s. The next throw starts from .24 again and the layer smooths the way back. After the last one the layer fades out over .15 s.
- The first throw must answer within .06 s of the press. There is no wind-up before it.
- She faces where she runs, not where she throws. Turn the upper body towards the target by up to 100°, spread over the three spine bones and eased in over .06 s. If she stands still, turn all of her.
- Her right dagger is hidden from the first throw to the end of the layer. The knife to be thrown is in that hand until it leaves.
- Not possible during Impale's cast, an act that is not `free`, or a blow before its `free` time: `use` returns false and the press waits its 0.2 s.

**The knives**
- The dagger model has three meshes. Use three `InstancedMesh`es of 24, scaled to .62, all moved together. Oldest one first when they run out.
- Aim at the chest of `aim.who`. If nobody is outlined, fly level towards the cursor at chest height. Lead a moving target.
- A knife moves 22 cm per step, so test the whole way of each step: against every living thrall (within .28 m of the line from hips to head) and against the level (`Physics.ray`). The nearest hit counts. She can hit somebody other than the target if he is in the way.
- A thin trail in the colour of Impale's (`throwTrail`), and spin about the long axis.
- **In a thrall:** it stays in the bone it hit, half its blade deep, until he dissolves. When he is cut apart it stays with the piece that has that bone, through `Pieces.bone`; if the cut goes through the bone, take the side of the plane it is on. At most 8 per thrall.
- **In stone:** it sticks where the ray hit with a few sparks, trembles for .15 s, and fades after 20 s. If it reaches 14 m it drops to the ground and fades.
- A killing knife does not cut. He falls the ordinary way.
- Blood: about 8 drops, and `Bleed.spray` with 2 rays. Respect `world.gore`.

**Demo for the Timeline:** all five at the first thrall, .18 s apart, with her running sideways from the third on. Length 2.5 s.

**Done when** (`tools/checks/knives.mjs`)
- Holding the button throws five in under 1 s, then none until 2 s after the first.
- Each of five at a standing thrall 8 m away takes 30, and the fifth knife is still in him when he moves.
- While she runs, throwing changes neither speed nor foot drift by more than 5%, and no joint jumps by more than the limits in `timeline.mjs`.
- A thrall in the way is hit instead. A column in the way stops it. None goes through a wall in 200 throws from random places in the castle.
- Cutting a thrall with knives in him leaves every knife within 5 cm of a piece. Replay is exact. Nothing is left after a reset.

**Built.** `tools/checks/knives.mjs`. What turned out differently:
- **The throw starts at .29 of the clip, not .24.** Coming from the very back, her hand changed speed by 30 cm per step (the limit is 20). At .29 her arm is already up, and it still reads as a throw.
- **The layer has its own inertializer.** The one she already has would also have touched her legs.
- **The turn of her upper body** is worked out in the pose (`twist` in `pose.ts`), before `commit`, so that whatever comes next smooths it away too.
- **Knives land between his waist and chest,** never twice in the same place. All of them in the same spot looked like one.
- **A knife that passes him closely** is moved in by up to a few centimetres, so that it always sits in flesh. It stays with his trunk, neck or head, never with a hand that happened to hang in front.
- **`Pieces.onSplit`** tells every skill who came apart into what (`split` in a slot). The knife goes to the piece whose skin is closest to its point.
- **The first stretch from her body to her hand** counts as flight: her hand may already be past him, or in a wall.

---

## Task 3: Shadow Step (Space)

**Goal:** a dodge roll that dissolves into smoke, gets her out of anything, and slips through enemies. File: `src/game/skills/shadow.ts`.

| | |
|---|---|
| Direction | WASD if held, otherwise where she faces |
| Distance, time | 4.2 m in .45 s, most of it early. Over after .55 s |
| Cooldown | none, but the next one starts .6 s after the last at the earliest |
| Untouchable | from .03 to .40 s (`safe`). Nothing hurts her yet; task 7 uses it |

- It is an `Act`. Clip `Roll`, measured: she leaves the ground at .15, is head down at .45, on her back at .70, on her feet again at .80 and up at 1.1. Play .08 to .80 in the first .38 s and .80 to 1.0 in the rest. It becomes `free` at .42 s, and running takes over without a stop: hand her velocity on.
- She turns into the direction within three steps, whatever she was doing.
- **Shadow:** she dissolves quickly (`u.dissolve` to .9 within .06 s), is only a streak of smoke in the middle, and is solid again at .42 s. A ghost stays where she started (`World.ghost`) and smoke marks the whole way. Move the code that poses the ghost and `puff` out of `skillEvents` so both skills use it.
- **It interrupts** blows at any time and a throwing layer. It does not interrupt Impale's cast or Thousand Cuts.
- **Through a thrall:** everyone within .75 m of her way gets an open wound (3 s, 1.35, like Impale's), a light flinch and a little blood. If the roll would end inside somebody or less than 1.1 m past him, it carries on until she is 1.1 m behind him, at most 1.2 m further. If she passed through anybody and no WASD is held, she comes out facing the outlined one, otherwise the last one.
- A click during the roll strikes as she comes out, with the dash cut (`DASH` in `slash.ts`), as after Impale.
- `Level.solve` runs on every step, so she slides along walls. A roll against the parapet of the bridge must not take her over it.
- Watch the cloak: at .70 she lies on it. It must not end up under the floor or through her.

**Demo for the Timeline:** a roll through the first thrall, then a click. Length 1.8 s.

**Done when** (`tools/checks/shadow.mjs`)
- 4.2 m ± .1 on open floor in each of eight directions, and she runs on at more than 4 m/s within .1 s of its end when WASD is held.
- 100 rolls from random places in the castle never end outside the floor or in an obstacle.
- Rolling through a thrall leaves her behind him with his wound open, and a click then lands the dash cut on him within .25 s.
- No joint jumps between running, roll and running. Nothing of her is lower than -5 cm, cloak included. It works in the middle of each of the four blows.

**Built.** `tools/checks/shadow.mjs`. What turned out differently:
- **The clip runs slower between .58 and .70,** where she drops onto her back. At an even speed her hips stopped within one step, which looked like a slam.
- **She turns round to him inside the smoke,** from .27 s on, while there is nothing of her to see. The three steps of her turn into the roll fall partly before that, so a roll backwards is the one place where joints do move further than usual.
- **How far she comes out behind him** is counted from the moment a click or running may take over (.42 s), which is 94% of the way.
- **The cloak needed nothing.** It is never lower than 2.5 cm and follows her round.
- **Two older bugs came to light.** `Level.solve` could not get past a grave closer to the edge of the floor than she is wide, and left her standing in it. And her toes could dip 7 cm into the floor in a transition: `ground` only looked at the ball of the foot.

---

## Task 4: running to the target

**Goal:** clicking a thrall who is out of reach brings her to him. Today she cuts the air. Files: `Target.ts`, `main.ts` (`input`), `World.attack`, a little of `Assassin.ts`.

- Left click on an outlined thrall further away than `SEEK` (3.1 m): she runs up to him at full speed and strikes once. Holding the button carries on into the combo.
- **The first blow grows out of the run.** It starts while she is still moving, about 1.9 m away, and her speed carries her the rest. Today `attack` slows her down hard (`-18` in `stepSwing`): keep the speed until the hit.
- WASD takes over at once. So do Impale and every other skill.
- She stops when he dies, when the target changes, when the button is released before she arrives after a hold, or when she has got no closer for half a second. A single click is carried through to its end.
- She slides around graves and columns with `Level.solve`. If the straight way is blocked by a round obstacle, aim beside it. Finding a way around whole walls is not needed.
- The outline stays on him during the run: `Target.step` lets go beyond `SEEK + .6` today.
- Clicking on empty ground still cuts the air on the spot, and she still turns to anybody within `SEEK`.

**Done when** (`tools/checks/chase.mjs`)
- Holding the button on every thrall in the castle, from 20 starting places in the same area (chapel, bridge, graveyard), brings her to him, and the first blow lands.
- Between running and the hit her speed never falls below 1 m/s, and no joint jumps.
- She never leaves the floor. One click gives one blow. WASD during the run turns her within .1 s. Killing him ends the run.

**Built.** `tools/checks/chase.mjs`: 160 runs, all arrive, 3.8 s at most. What turned out differently:
- **It lives in `World`** (`chase`, `stepChase`), not in `main.ts`, so that it is part of the simulation and can be replayed. `h.drive` is where she runs by herself, `h.wish` still belongs to the player and always wins.
- **The way past an obstacle** (`Level.way`): she takes the heading closest to the straight one that is free for the next 3 m, and stays on the side she has chosen. That also gets her round groups of gravestones, not only single ones.
- **Her speed goes into the blow whenever she runs at somebody,** also with WASD and a click within reach, not only after a click from afar.
- **When she cannot get closer** she stops, and does not try again before the button has been up. Otherwise holding would start the same run over and over.
- **Clicking during a roll** at somebody out of reach carries on into the run.

---

## Task 5: bodies that collapse

**Goal:** a dying thrall goes limp where he stands and falls the way he was hit. A severed arm bends at the elbow. This is step 7 of [dismemberment-plan.md](dismemberment-plan.md): read "The wound", steps 4 and 5 and "Limits" there first. Files: `src/gore/Pieces.ts`, `physics.ts`, `Bleed.ts`, `Enemy.ts`, `quality.ts`.

**Today** he plays `Death01`, and what is cut off falls as one stiff solid: a rigid body with up to twelve convex shapes, one per limb segment (`shapeOf`, `LIMBS`). If a leg is gone, the rest tips over stiff as well.

**What to build**
- One rigid body per segment. Split the trunk in two (`pelvis` and `spine_01`; `spine_02`, `spine_03` and the clavicles), which makes 13 with the twelve in `LIMBS`. Joints: waist, neck, shoulders, elbows, hips, knees, ankles.
- Every piece gets the joints whose two sides it has. A piece with one segment stays as it is.
- Every piece gets its own `Skeleton`. Each segment moves the bones that belong to it, keeping their places relative to it, and the skin follows. `Loose.group` then stays put. `Pieces.bone`, `cutLoose`, `spread`, the settling code and `Bleed` have to agree with that.
- **He goes limp without a visible switch.** The segments start in the pose and with the speed his bones had at the moment he died (difference between his last two steps), plus the push of the blow at the segment it hit. For the first .35 s, motors in the joints pull towards `Death01` with a strength that fades to nothing.
- A killing cut works as now: cut during the freeze, and when time goes on every piece collapses with its own part of the push.
- After 4.2 s today, he is whole again at his starting place. Keep that. The collapsed body stays on the ground like other pieces and fades with them.
- Add `bodies` to `Tier` in `quality.ts`: 6, 4 and 2 on High, Medium and Low. Beyond that, the oldest one that is still moving is put to sleep where it is.
- Cut mode: with falling on, pieces are jointed too. With hanging on, nothing changes.
- Remove `topple` and the "stiff" special case.

**What was measured on Rapier 0.21.0, the version in use**
- `JointData.spherical` returns a `GenericImpulseJoint`, whatever the type definitions say. `configureMotorPosition` does not exist on it, although TypeScript accepts it after a cast.
- Ball joints do have limits, through the raw interface: `(j as any).rawSet.jointSetLimits(j.handle, axis, min, max)` with axis 3, 4, 5 for x, y, z, in radians. ±.5 rad held at ±29°, a twist limit of ±.3 at 18°, and one-sided limits work too.
- Motors work the same way: `rawSet.jointConfigureMotorPosition(j.handle, axis, target, stiffness, damping)`. With a stiffness of 40 they only slow an arm down.
- `RevoluteImpulseJoint.setLimits(min, max)` works directly. A knee limited to 0 to 2.4 rad did not bend backwards at all.
- Limits count from how the two bodies are turned when the joint is made. Give each body the axes of its bone in the **rest pose**, not the pose he died in. If he dies outside a limit, begin with a limit wide enough and close it over .3 s.
- Two segments that overlap at the start push each other apart. For neighbours, `joint.setContactsEnabled(false)`. For others that overlap at the start (thigh and thigh, arm and chest), connect them with an empty joint, `JointData.generic(a, b, axis, 0)`, and switch its contacts off: tried, they then stay where they are.
- Six bodies of 13 segments cost .5 ms per step while falling (two steps per frame at 60 fps), were all asleep after 5 s, and ended bit for bit the same twice, also after restoring the world from a snapshot. That is about the whole physics budget, so use continuous collision only for hands, feet and heads, and measure.

**Starting values for the limits** (degrees, judge them in pictures): neck ±40 forward and sideways, ±50 twist. Waist 50 forward, 20 back, ±20 sideways and twist. Shoulder 130 forward, 40 back, 100 outwards, 20 inwards, ±60 twist. Elbow 0 to 140, one direction. Hip 110 forward, 20 back, 40 outwards, 15 inwards, ±30 twist. Knee 0 to 135, one direction. Ankle ±35.

**Done when**
- `tools/checks/collapse.mjs`: all eight thralls killed in different ways end up lying on the floor, nobody stands or kneels upright, everything is asleep after 6 s, and nothing is more than 6 cm in the floor.
- Sampled over 60 deaths, no elbow or knee ever bends more than 5° the wrong way, and no joint comes apart by more than 2 cm.
- In the first step after death no bone moves more than twice as far as in the step before.
- A forearm with its upper arm bends at the elbow while falling. Cut again, both parts go on.
- Replay is exact. All checks in `falling`, `cutting` and `blood` pass. Physics stays under 1 ms per frame on a real machine: print the number, the owner will confirm it.
- Frame sheets of at least six different deaths, looked at one by one: no crossed limbs, no spinning, no standing on the head.

**Built.** `tools/checks/collapse.mjs`; the segments and their limits are in `src/gore/joints.ts`. What turned out differently:
- **Limits count from the middle of their range.** Rapier goes by the sine of half the angle, so counted from straight a folded elbow slipped past half a turn and was thrown back. Elbows stop 20° and knees 3° before they are straight, because they give a little under his weight.
- **Twist he dies with stays in the joint.** The clips turn his forearms by up to a quarter turn, far outside any limit.
- **No hard continuous collision on jointed parts.** It stops a body halfway through a step and tears its joints open (42 cm). Heads, feet and forearms use the soft kind. Thin limbs get a least resistance to turning, or the joints make them whirl, and no limb may move much faster than the rest of him.
- **Jointed bodies never sleep in Rapier.** In 0.21 they sometimes went half to sleep: no contacts any more, but gravity, so they sank through the floor. `Pieces.pin` nails down what has not moved for half a second, and lets go when a piece beside it disappears.
- **Left alone, a third of them stayed on their knees.** After the first .35 s legs and back stretch a little, and whatever is highest leans to one side, more the longer it stays up.
- **Beyond `bodies`** the oldest is only stopped once it is slow, so nobody freezes in the air.
- **A fresh piece passes through those limbs of its thrall that are right beside it.** A limp piece would catch on them.
- **The solver works harder on a body only while it needs to:** when an elbow or knee is forced past its end, or a limb is flung about. Otherwise elbows gave way by up to 20°.
- **The scarf counts as part of his neck.** Shapes are otherwise made from flesh alone, and it sank into the floor.
- **Knives go with the skin** once he is dead, not with one bone: at the neck the skin follows two.
- **In the first step** the push of the blow is not counted. Without it no bone moves more than twice as far as before.
- He used to dissolve before he came back. Now his body stays, so `cutting` and `blood` check that instead.
- **Not measured on a real machine:** without a graphics card six bodies falling at once take 1.1 to 1.9 ms per step, of which there are two per frame. That is more than the .5 ms noted above. The first step of each body takes about 4 ms, for finding its shapes. If it stutters, lower `bodies` in `quality.ts`.

---

## Task 6: Thousand Cuts (R)

**Goal:** her big finisher, and the best showcase for the slicer. Time almost stops, she flashes from one enemy to the next, lands with her back to them, there is a moment of silence, and then all of them fall apart at once. File: `src/game/skills/cuts.ts`.

It hits **every living enemy** within 12 m of her, wounded or not. It needs at least one. It takes 400 health from each, which kills a thrall. Cooldown 20 s.

| Time | What happens |
|---|---|
| 0 | She sinks into a crouch, blades back (`Sword_Dash` 0 to .15). From .1 s everything but her stands still. The camera begins to pull back |
| .28 | She dissolves in .04 s and leaves a ghost |
| then .1 s each | One flash per thrall. Starting from her, always the nearest who is left. With fewer than six, go round again until there were six |
| last | She appears 2.5 m past the last one, low, her back to them (`Sword_Regular_C` .70 to 1.05 in .18 s) |
| + .5 s | Silence. Nothing moves but her cloak |
| end | Everything at once: the lines flash white and vanish, blood, camera shake .16, all fall apart. She rises (`Sword_Regular_C` 1.05 to 1.95), and is `free` from here on |

- **A flash:** she comes in 1.2 m before him and leaves 1.2 m behind him, straight through, visible for .05 s in the middle in a strong pose. Take turns between `Sword_Regular_A` at .24, `Sword_Regular_B` at .26, `Sword_Dash` at .37 and `Sword_Regular_C` at .66. Make a pool of six ghosts (`ghostMaterial`), each fading on its own. One thin bright line stays in the air through his chest, tilted differently for each: a small pool of quads with the material of `Ribbon`.
- **Standing still:** add `World.still`. While it is set, enemies, pieces, blood and other particles get a time step of 0 (smoke and sparks a tenth), and she gets the full one. `step` already does the same for everyone during the freeze of a hit.
- **The cuts happen in the silence.** One every third step, so that two never fall into one frame. The plane goes through his chest along the line he was given. While `still` is set the pieces hang exactly where they were, so nothing shows until the end. With three enemies or fewer, cut each twice.
- Health drops for all of them in the same step, at the end. The push is the direction of the flash times 2 m/s.
- Respect `world.gore`: with 1 or 0 nothing is cut, and they all drop at once. Respect `Q.parts`.
- She cannot be interrupted or hurt from start to end (`safe`, not `free`). It can start out of a run, a blow, or the end of a roll.
- **Camera:** `World.view: { at, wide } | null`, the middle of everyone involved and how far out they reach. `aimCamera` eases towards it and moves away along its own offset until all fit, at most 2.2 times as far, and comes back after the end. Do not use the window size in the simulation.
- Keep her on the floor with `Level.solve`, also when a thrall stands at a wall or on the bridge.
- **Demo for the Timeline:** the three thralls of the chapel. In the graveyard there are five.

**Done when** (`tools/checks/cuts.mjs`)
- From the middle of the graveyard all five die in the same step, and each is in at least two pieces. The three in the chapel likewise. One alone gets six flashes.
- Thralls 13 m away are untouched. With nobody near, no charge is spent.
- While time stands still no thrall and no piece moves by more than .1 mm.
- Never two cuts within three steps. With gore off nobody is cut and all die.
- She ends on the floor, facing away from the last one. Replay is exact.
- Frame sheets from the `game` camera at 12 moments, in the chapel and in the graveyard: every thrall is in the picture, and the lines can be told apart.

**Built.** `tools/checks/cuts.mjs`. What turned out differently:
- **The half second of silence counts from when she has landed.** The whole thing takes 1.6 s with up to six enemies, and .1 s more for each one above that.
- **She goes straight on through each of them unless there is no floor behind him,** or somebody else stands there: then along the closest way that is free. When she comes round again she takes another direction, so that the lines cross.
- **The camera stays wide for .8 s after the end,** or the ones at the edge would fall outside the picture.
- **Each line is two strips across each other,** so that it shows from every side without knowing where the camera is.
- **How they will fall is worked out in the silence as well,** one body per step, so that the end does not stutter (`Pieces.prepare`).
- **On Low there is only room for some of the cuts:** three with five enemies. The others drop whole. Over the limit, the crumbs of a cut now go before its big pieces.
- **Out of a blow or an act she no longer turns by up to 12° in one step** when she runs on. This goes for every blow.

---

## Task 7: thralls that fight back

They notice her, walk up (`Zombie_Walk_Fwd_Loop`) and strike (`Zombie_Scratch`). She gets health and a reaction to being hit. Shadow Step's `safe` starts to matter.

**Decided by default, all easy to change** (`FIGHT` in `src/game/fight.ts`, `HURT` in `src/game/fall.ts`):

- They fight only in Free play. The switch "They: Fight back / Stand still" in the test room is remembered; it starts on "Fight back".
- A thrall notices her within 9 m in front of him or 3 m behind him if no wall is in between, or when he is hit. He walks about 1 m/s, much slower than she runs, and goes home when she is 15 m away.
- She has 100 health and a strike takes 14. Two strikes are never less than .4 s apart, however many stand around her. After 4 s without a scratch she recovers 9 per second.
- A strike can be walked out of, rolled through or stopped with a blow. Knives do not stop it.
- With no health left she falls, lies there and gets up again on the spot with full health, throwing back whoever stands close. There is no game over.

**Built.** `tools/checks/fight.mjs`. What turned out differently:

- **Being hit does not interrupt her.** Only her upper body flinches, on top of whatever she is doing. A stop on every scratch would break "no pause between actions".
- She is pushed apart from her running speed, otherwise she turned towards where she was pushed.
- The long step of `Zombie_Scratch` carried him into her. He now only steps as far as there is room.
- A hit in the middle of a strike threw him to the floor for a moment: the blending measured speed over a step that had no length, because time was frozen. Fixed in `src/anim/pose.ts`.
- They have no path finding. They walk straight at her and slide around what is in the way, which was enough from all 32 places tried in the castle.
- Whoever is dead does not come back while she stands within 3 m of his place.

## Task 8: losing limbs while alive

Hits add up per limb: he loses an arm and strikes with the other, loses a leg and crawls. Losing the head or being cut through the trunk always kills. See also step 8 in [dismemberment-plan.md](dismemberment-plan.md).

**Decided by default** (`HOLDS` in `src/game/limbs.ts`): an arm holds 100 damage, a leg 110, beside his 300 health. Only with gore on Full.

- Which limb a blow meets depends on where the blade comes from: the arm on the side it enters, or the leg on the side a downward blow leaves. Rolling through him twice takes a leg.
- With one arm gone he strikes with the other. With both gone he uses his head, for 8 instead of 14.
- With a leg gone he crawls and grabs at her legs, also for 8. With a leg and both arms gone he dies.

**Built.** `tools/checks/limbs.mjs`. What turned out differently:

- **The usual three blows on one thrall from the front rarely take a limb**, because the first two meet different arms and the third kills. Limbs come off when she comes from the side, changes targets or rolls through.
- The cut slides along the limb to a place that comes off clean. Through the rim of a boot, or with his hand beside his thigh, it left crumbs or took a finger along, so a cut that would give more than two parts is tried a little further along. 407 of 407 random cuts were clean.
- There is no crawling clip. It is made from `Swim_Fwd_Loop` with his hips on the floor, which had to be added to `public/assets/enemy_and_clips.glb`; the other clips are unchanged.
- She bows down into her blows at a crawler, otherwise the blade went over him, and stands further back.
- `reach.mjs` now leaves cuts through limbs out, because it judges killing blows. Its limits are the same.

## Later, not ready to start

These need decisions from the owner first.

- **Sound** has a plan of its own: [sound-plan.md](sound-plan.md). Its first four steps are built, all but the last can start.
- **Running and walking** too: [walking-plan.md](walking-plan.md). Its first four steps are built, the last one needs a decision.
- **A story**: [story-plan.md](story-plan.md) the heroine is a vampire in a guild of thieves who kill for three churches and make it look like beasts. Ten steps, all built. What comes after the inquisitor's deal is not planned in detail yet.

## For the owner: how to hand this out

Start with task 1. When its pull request is merged, start any of the others side by side:

```bash
claude --cloud "Do task 1 of docs/game-plan.md"
```

Try each branch yourself before you merge it, because feel and speed cannot be judged without a graphics card: `git fetch && git switch <branch> && npm start`. After each merge, the branches still open have to take in the new `main`; ask their session to do that.

**Picked by default. Change them here before a task starts:** right button, Space and R as keys. Knives do 30 damage. The roll has no cooldown and opens wounds. Thousand Cuts reaches 12 m, kills any thrall and has a cooldown of 20 s. P pauses in Free play. For thralls that fight back and limbs, see tasks 7 and 8.
