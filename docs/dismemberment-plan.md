# Dismemberment plan

Status: steps 1 (the slicer), 2 (the wound), 3 (Cut mode), 4 (falling pieces), 5 (the slash) and 6 (blood) are built and checked: the first version is complete. Steps 7, bodies that collapse, and 8, losing limbs while alive, came later, as tasks 5 and 8 of [game-plan.md](game-plan.md).

**Goal:** a blade cuts a thrall wherever it actually passes through, at the angle it was swung. The halves separate, show flesh and bone inside, fall with weight, and leave blood behind.

**First version (steps 1–6):** a slash on the left mouse button that cuts on killing blows, and a test mode where you draw a line across a thrall and it splits there.
**Later (steps 7–8):** bodies that collapse with physics, and thralls that lose limbs and keep fighting.

## Decisions

| Question | Decision | Why |
|---|---|---|
| Fixed cut points or cut anywhere? | Anywhere, from the blade's path | Fixed cuts always land in the same place. Warlander dropped them for that reason; Dead Island 2 also splits along a plane |
| How are the halves animated? | Both stay attached to the skeleton | A living thrall can lose an arm and keep moving. Freezing the pose first would be simpler but rules that out |
| Partial cuts? | No, every cut goes all the way through | Half-attached parts need a different technique. Dead Island 2 has the same limit |
| Physics | Rapier (`@dimforge/rapier3d-compat`, Apache-2.0), loaded only when a look with enemies starts | Joints, joint limits and stable contacts are hard to write well by hand |
| Blood stains | Painted into a mask that the floor material reads | Cost stays the same however much blood there is. Killing Floor 2 used the same idea |

## What we start from

Measured on `public/assets/thrall.glb` (29,555 triangles, 24,666 vertices, 65 bones):

- **Cuts close cleanly.** The skin outline had no gaps at the neck, waist, chest, upper arm or forearm. Splitting head to toe left 4 loose ends in the skin, so small gaps must be bridged. *Built differently:* the open rims are stitched once while loading, see step 1.
- **There is no body under the trousers.** Skin stops at the belt (1.00 m). Below that the trousers are the body, and their outline is closed at thigh and shin, so that is what gets filled. The trousers end at the boots (0.41 m), so from there down the boots are the body.
- **Clothing is made of separate shells:** 12 pieces of outfit, 19 of iron, 3 of wrap. Each must be told which half it belongs to.
- **Speed:** a simplified cut took about 1.2 ms, and 15 ms the first time. That test left out filling the wound, uploading the result and physics.
- **Frame rate to protect** (castle level): 86 fps on the RX 6800M at high quality, about 75 fps on the built-in chip at low.

Things in the code this has to respect:

- `World` runs in fixed 1/120 s steps, and `seek()` replays from zero. Cuts and physics must give the same result every time, or the timeline breaks.
- Dissolve, wound glow and character shaders read positions in the rest pose. Cut geometry must keep rest-pose positions, or those effects will jump.
- All thralls share one geometry. A cut one needs its own copy, and must get the shared one back in `Enemy.reset()`.
- The `Skill` type is written around Impale (throw, teleport, stab). A slash has none of those, so those fields must become optional.

## How a cut works

1. **Find the plane.** Take the blade's base and tip from two moments either side of contact. The blade's direction and its movement define the plane.
2. **Limit it to what the blade reached.** A plane is endless: a waist cut would also take off both hands. Only outlines inside the blade's sweep count. The reach is stretched past the real blade, since a 35 cm dagger could never pass through a chest.
3. **Pose the body.** Work out where each vertex is right now, on the CPU, using the same bone matrices as the graphics card.
4. **Split the triangles.** Each one goes to one side or is divided at the plane. New vertices blend position, normal, texture coordinate and bone weights from the edge they sit on. Weights keep the four strongest bones and are scaled back to a total of 1.
5. **Find the pieces.** Group connected skin and trouser triangles. Assign each clothing shell to the piece that shares its bones and side of the plane.
6. **Fill the wound.** Join the cut edges into closed outlines, bridge gaps under 1 cm, and fill them. Where trousers surround skin, fill only the skin. Both halves get a matching surface.
7. **Hand over.** The piece with the pelvis stays the enemy. The others become loose pieces with the cut's own speed added.

**Inside the wound:** one flesh material for every cut. It measures the distance to the edge and to the nearest bone, both in the rest pose: thin skin rim, pale fat, dark muscle, then bone. The chest also gets ribs and a darker cavity. It is wet at first and dries over about 20 seconds.

## New files

| File | Job |
|---|---|
| `src/gore/slice.ts` | Steps 3–6 above. Plain arrays in and out, no scene, so it can be tested alone |
| `src/gore/flesh.ts` | Paints wounds, and their material |
| `src/gore/anatomy.ts` | Where bones and organs are |
| `src/gore/Pieces.ts` | Loose pieces: physics bodies, limits, fading, clean-up |
| `src/gore/Stains.ts` | Blood mask for floors, splashes on walls |
| `src/gore/Bleed.ts` | Spurts, trails, pools: everything that bleeds |
| `src/gore/physics.ts` | Rapier setup, level colliders, stepping, reset |
| `src/game/slash.ts` | Timing and feel of the slash, like `impale.ts` |

Changed: `skill.ts` (optional fields), `Assassin.ts` and `World.ts` (second skill, blade path), `Enemy.ts` (cut state, reset), `Lab.ts` and `index.html` (skill picker, Cut mode), `kit.ts` (solid shapes, floors read the blood mask), `quality.ts` (limits), `tools/check.mjs`.

## Steps

Each step ends with something to look at and new checks in `npm run check`.

### 1. The slicer
Build `slice.ts` and run it on the thrall in several poses.
**Done when** 500 random cuts give no invalid numbers, no open wounds in the skin or trousers, weights that total 1, and the same result twice. The two halves' surface area, without the wounds, matches the original within 0.1%.

**Built.** `npm run check:slice` runs the 500 cuts in ten poses, plus named cuts, cuts limited by reach, and repeat cuts. All pass, with area and volume unchanged. What turned out differently:

- **The body is closed once, while loading.** Hidden triangles join skin to trousers, trousers to boots and boots to feet, which makes one closed solid. Every plane then gives closed outlines, so nothing has to be bridged, nudged or retried.
- **Clothes that move with the legs are trousers, except coats and aprons.** Those lie over the body whatever they follow (`OVER` in `slice.ts`). The robes of the people in the den follow the knees since they sit in them, and the old woman's apron was then cut like flesh. `tools/checks/robes.mjs` checks it.
- **Outlines that cross themselves are split at the crossing.** A bent thrall passes through itself at the armpits and groin, so this is common.
- **New vertices are solved, not only blended.** With four bones per vertex, blending alone put some up to 3.4 cm off the cut at the groin. The rest position is now adjusted so they sit exactly on it.
- **Belt, collar and shackles are cut and filled in their own material.** Rivets and chain links go to one side whole.
- **Speed:** on the laptop, a cut within a blade's reach takes about 4 ms in the check, and about 6 ms (arm) to 9 ms (waist) in the browser, painting the wound included. That is over the 4 ms budget, but it happens once per cut and falls inside the freeze of step 5. If it still shows, move the slicer to a background worker.
- **Clothing is cut along the whole line** if any of it lies on a wound. Where the body stays whole, both sides stay together and nothing shows. Cloth that still joins two pieces, like a sleeve at the armpit, tears there.
- **Checked the way the game cuts:** 1,000 cuts within a blade's reach on thralls turned and placed around the level, and 500 cuts through limbs, which all come off.
- The glb stores its attributes interleaved. Read them with `getComponent`, not from `.array`.

### 2. The wound
Build `flesh.ts`, and check cuts at the neck, chest, waist, arm and thigh up close.
**Done when** no view shows a hollow body, and the wound does not swim when the thrall moves.

**Built.** `node tools/wounds.mjs castle` draws close-ups of ten cuts (`.shots/wounds-castle.png`); add `1` for dried ones. What turned out differently:

- **Wounds are painted once, at the moment of the cut.** Every wound gets a spot on one shared picture that stores the distance to skin, bone and organs. The material turns those into layers. The rest pose is not used: at bent joints it would have distorted the layers.
- **Bones, ribs, skull and organs are simple shapes** in `src/gore/anatomy.ts`, placed to the thrall's measurements.
- **All thralls share one set of materials.** With one set each, the first cut on every thrall froze the game for about 150 ms. A hidden cut while loading prepares the rest.
- **The picture has room for roughly a hundred wounds,** then starts painting over the oldest. Step 4 must remove pieces before that happens.

### 3. Cut mode
A third mode beside Timeline and Free play: pause, drag a line across a thrall, and it splits. Pieces can be cut again.
**Done when** any line across a thrall gives a clean split from every camera.

**Built** in `src/CutMode.ts`. The line on screen and the camera make the cutting plane, and its ends limit the reach. `npm run check` draws 96 lines over random body parts from the four cameras and cuts loose parts again. It works on every thrall the line crosses, one cut per frame, and keeps at most 40 loose parts per thrall. The parts are only pulled apart along the cut. Since step 4 they fall by default; F lets them hang instead.

### 4. Falling pieces
Add Rapier, with one solid shape per piece built from its outline. Pieces hit the floor, walls and graves, and can fall off the bridge.
**Done when** pieces come to rest without jittering or sinking, and replaying the timeline lands them in the same place.

**Built** in `src/gore/physics.ts` and `Pieces.ts`. What turned out differently:

- **The level describes itself.** Every stone, column, gravestone and ground in `kit.ts` notes its solid shape in `userData.solids` as it is built, so all looks work without extra lists. The castle has about 1,000.
- **A piece is up to twelve solids,** one per limb segment, not one. A single shape would have filled the space between arm and body, and pieces would have lain on thin air.
- **Flat ground is a slab a metre thick.** Thralls stand a hair inside the floor, and with a thin surface their cut feet got stuck under it.
- **The start of the physics world is saved as bytes** and restored on reset (about 1 ms in the castle).
- **In Cut mode the rest of a cut thrall holds falling pieces up like a statue,** as long as it has both feet. Since step 7, whoever loses a leg collapses.
- **Pieces stay on the ground** when the thrall comes back, and fade after the times below.
- **Speed:** one kill costs about 0.4 ms per frame while its pieces fall, twelve moving pieces about 1 ms. Loading takes 0.4 s longer, and the download grows by 1.7 MB.

### 5. The slash
Start from the sword swings already in the clip library (`Sword_Regular_A`, `B`, `C`) and judge them in the test room before choosing. A killing blow cuts, with a short freeze as the blade passes through. Other hits stagger. Impale stays as it is (it was changed afterwards: she now comes out of the teleport with a quick cut that leads into these three blows).
**Done when** the cut matches the visible blade within 5 cm and 5°, and her arms and blades clear her own body, as already checked for Impale.

**Built** in `src/game/slash.ts` as the basic attack, on the left mouse button instead of E. Three blows (`Sword_Regular_A`, `B`, `C`) worth 300 damage together, one thrall's health. What turned out differently:

- **She stands up into each blow.** The clips crouch so low that the blade passed at his thighs. Hips and back are raised around the moment of the hit, which brings the cut to his chest.
- **The cutting plane comes from the blade itself:** its direction and the way its tip moves at the moment of the hit.
- **It ends where the blade does.** At first the plane was endless and took off arms, and even the head, that the dagger never got near. Now it is a fan in front of her that ends 18 cm past the middle of him (`fan` in `Pieces.ts`, `tools/checks/reach.mjs`). Arms the blade really passes through still come off.
- **The cut happens inside the freeze** that follows a killing blow (0.13 s), one cut per step when several die at once.
- The rest of the body still plays the old death animation.

### 6. Blood
Stumps spurt with a slowing heartbeat, and pieces trail blood. Drops paint the mask where they land, and pools grow under bodies. Two 2048-pixel masks, one per half of the level, give about 2 cm per pixel. Walls get a small, limited number of decals.
**Done when** 200 kills cost no more per frame than one.

**Built** in `src/gore/Stains.ts` and `Bleed.ts`. What turned out differently:

- **One mask, not two.** It covers the walkable part of the level at 2 cm per point on High, and also notes when each drop landed, so blood darkens and dries over 40 s.
- **Splats keep the larger value where they overlap,** so the order of painting does not matter and replays are exact.
- **Stone near the floor reads the mask too,** or the bridge and steps would stay clean.
- **Wall splashes are found with rays** through the physics world, and shrink until they fit on the wall.
- **Speed:** no measurable difference in frame time from the version without blood.
- **The gore setting is in the settings:** Full, Blood only, Off.
- **The bloom has an upper limit now.** The moon mirrored in puddles used to fog the screen in the graveyard.

**First version ends here.**

### 7. Bodies that collapse
Replace the fixed death animation with jointed bodies: about 15 parts, with knees and elbows that only bend the right way. The current animation leads into it, so there is no visible switch. Pieces use the same system, so a severed arm bends at the elbow. The details are in [task 5 of the game plan](game-plan.md#task-5-bodies-that-collapse).

**Built.** 13 parts. What turned out differently is under [task 5](game-plan.md#task-5-bodies-that-collapse).

### 8. Losing limbs while alive
Needs thralls that chase and attack first. Hits then add up per body region: lose an arm and attack with the other, lose a leg and crawl. Losing the head or being cut through the torso always kills.

**Built** as [task 8 of the game plan](game-plan.md#task-8-losing-limbs-while-alive), with what turned out differently.

## Limits per quality level

| | High | Medium | Low |
|---|---|---|---|
| Loose pieces | 24 | 14 | 8 |
| Collapsing bodies at once (step 7) | 6 | 4 | 2 |
| Pieces fade after | 60 s | 40 s | 20 s |
| Wall splashes | 96 | 48 | 20 |
| Blood mask, points per metre | 50 | 40 | 28 |

Over the limit, the oldest piece off screen goes first.

**Time budget:** at most 4 ms for a cut on this laptop, and 1 ms per frame for physics. At most one cut per frame; others wait for the next.

## Risks

| Risk | What we do about it |
|---|---|
| Stutter on the first cut | Solved in step 2: a hidden cut while loading, and materials shared by all thralls |
| The outline crosses itself or stays open, so the wound fills badly | Solved in step 1: the body is closed while loading, and crossings are split |
| Clothing goes with the wrong half | Assign by bones, then distance. Check visually in Cut mode |
| Physics breaks timeline replay | Rebuild the physics world on every reset, step it inside `World.step`, and add bodies in a fixed order |
| Too slow on the built-in chip | Limits above. If a cut still takes too long, move the slicer to a background worker and show the result a frame or two later |
| Rapier makes the first load slower | Load it alongside the models and measure the difference |

## To decide

Work can start with the defaults.

1. **When does the slash cut?** Default: killing blows only. Since step 8, hits that do not kill take an arm or a leg once it has had enough.
2. **Does Impale get its own finisher?** Settled: no. It leads into the basic attack, whose killing blow cuts.
3. **Is there a gore setting?** Settled: yes, with Full, Blood only and Off.

## References

- [Dead Island 2 developers on splitting zombies along a plane](https://kotaku.com/ama-reddit-dead-island-2-weapons-flesh-system-ps5-xbox-1850415887)
- [Warlander: from fixed cuts to real-time ones](https://store.steampowered.com/news/posts/?appids=1054040&appgroupname=Warlander&enddate=1563388673)
- [Cutting rigged models and blending bone weights (paper)](https://arxiv.org/pdf/2511.15398), read only as a search summary so far
- [Metal Gear Rising slicing, an outside analysis](https://simonschreibt.de/gat/metal-gear-rising-slicing/)
- [Killing Floor 2 gore and blood](https://en.wikipedia.org/wiki/Killing_Floor_2)
- [Killing Floor 3: M.E.A.T. 2](https://killingfloor3.com/news/meat-2/). Tripwire has not published how it works, as far as we found
