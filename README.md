# Tace

Browser dark-fantasy ARPG prototype (three.js r188, WebGPU). This stage is one heroine, Tace, a vampire among thieves, with a basic attack, a few skills, the first evening of her story and a test room.

**Controls** (also under *Settings* in the menu; Esc brings it): WASD to move, left mouse button to slash (hold it for the three-blow combo; the killing blow cuts). Clicking a thrall out of reach runs up to him first, Q for Impale: she throws a dagger, reappears behind the target already cutting, and the left mouse button carries straight on from there. The right mouse button throws knives, also on the run: five, and one comes back every two seconds. Space is Shadow Step: a roll through anything, also through thralls, which opens their wounds; a click on the way strikes as she comes out. R is Thousand Cuts: time stands still, she flashes through everybody within 12 m, and then they all fall apart at once; ready again after 20 seconds. Whoever the cursor is on, or she is fighting, is outlined in red, or in yellow if he leaves her alone: that is the target of everything. Nothing she does looks for a yellow one by itself. After Impale it stays the one she teleported to, until he dies, you leave him or you point at somebody else (`src/game/Target.ts`).

- **Play it in the browser**: https://scheaux.github.io/arpg-game/. Every push to `main` that changes the game is published there after a few minutes (`.github/workflows/pages.yml`). The game sits in a folder there, so files are addressed as `assets/...` and never as `/assets/...` in code
- `npm install`, then `npm run dev` and open http://localhost:5173
- `npm start`: does both, and opens Firefox on the fastest graphics chip (laptops with two chips usually put the browser on the slow one). If Firefox was already open on the slow chip, close it completely first
- **Main menu**: the story, the test room, settings, exit (`src/Menu.ts`, `src/settings.ts`; what stands behind it is `src/story/title.ts`). Esc stops the game and brings a smaller one. *Exit* closes the window, which a browser allows only for a window that has never gone from one page to another: go somewhere with `go()` in `src/main.ts`, never by setting `location`
- **One loading screen**, at the start, and none after: she goes from place to place in the same page, and while somebody plays, the next places are made ready beside it (`src/Ahead.ts`). How that works, and what to look out for when a place is added: *Places* in [the game plan](docs/game-plan.md#places)
- **Test room**: a workbench at the bottom of the screen, with two places, `?look=room` and `?look=castle` (the church, bridge and graveyard). It starts in Free play, with `?skill=impale` in the Timeline
- **Cut mode**: press Cut in the bottom bar, then drag a line across a thrall. Right-drag turns the camera, the wheel zooms, a click looks at another thrall, F switches between parts that fall and parts that hang in the air, R puts everyone back together (`src/CutMode.ts`)
- **Quality**: automatic, or Low / Medium / High in the settings (`?q=low`). Resolution also adapts while playing (`src/quality.ts`)
- **Pause** in the test room with P. In Timeline and Cut, Space does it too
- **Falling bodies**: segments, joints and how far they bend in `src/gore/joints.ts`, how they go limp in `src/gore/Pieces.ts`. How many at once is `bodies` in `src/quality.ts`
- **Thralls fight back** in Free play: they notice her, walk up and strike. The red globe is her health; it refills after 4 seconds without a scratch, and at zero she falls and gets up again. Step aside, roll, or stop a strike with a blow. "Stand still" in the bottom bar turns it off. Numbers in `src/game/fight.ts` and `src/game/fall.ts`
- **Who is there**: thralls, guards, the gravekeeper or beasts, in the panel or `?foes=guards`, `keeper`, `beasts`. Guards are people: they take her for a thief, may run, and do not come back. Numbers in `src/game/guards.ts`, `keeper.ts` and `beasts.ts`, what each kind of enemy can do in `src/game/kinds.ts`
- **Hunger**: Off, Hungry or Fed in the panel, or `?hunger=hungry`. Hungry she deals less and takes more, until she feeds (E) on somebody living. Numbers in `src/game/hunger.ts` and `src/game/feed.ts`
- **The story**: from the main menu, or `?chapter=noon`. Tace is hanged at noon, gets up at night, and has work to do. E does whatever is written above the skills. It goes on where it was left. X skips the hanging. One file per place in `src/story/`, what has been built of it in [the story plan](docs/story-plan.md)
- **What people say** is in `src/story/lines.ts`, all of it. What is said to her waits for *Continue* (E, Enter, Space or a click), and the camera comes closer to whoever speaks (`src/story/stage.ts`, `src/Talk.ts`); under *Dialogue* in the settings it goes on by itself. What is called out in a fight never stops anything (`src/Caption.ts`)
- **Limbs**: with gore on Full, a thrall that is hit often enough in one place loses that arm and strikes with the other, or loses a leg and crawls. How much each holds is in `src/game/limbs.ts`
- **Sound** begins with the first click. Volume in the settings, M turns it off. Listen to every single sound at http://localhost:5173/sounds.html and tick what you do not like. How loud and how deep each one is: `src/sound/sounds.ts`. `node tools/build-sounds.mjs` (needs ffmpeg) cuts and packs them from `assets-src/sounds/`
- **Skills** are one file each in `src/game/skills/`, listed in its `index.ts`. Pick the one the Timeline shows with its buttons or `?skill=impale`
- **Gore**: Full, Blood only or Off in the settings. Blood on the floor is in `src/gore/Stains.ts`, everything that bleeds in `src/gore/Bleed.ts`
- **Level**: castle chapel, bridge, graveyard in `src/looks/castle.ts` (layout, walls, enemies). The moonlight is `NIGHT` in `src/looks/looks.ts`, its sky and mist in `src/looks/sky.ts`
- **Tune the attacks** in `src/game/slash.ts`, `src/game/impale.ts` and at the top of each file in `src/game/skills/`: timing, hit-stop, reach, damage. The page reloads on save.
- `npm run check`: slicer, behaviour and frame-rate checks. `node tools/check.mjs slash blood` runs only those two files from `tools/checks/`. Works without a graphics card too, then without the frame rate
- `npm run check:slice`: only the slicer (`src/gore/slice.ts`); needs no dev server or graphics card. Add `-- --shots` for a picture of the named cuts in `.shots/slice.png`
- `node tools/check-slice.mjs --who=guard`: the same for anybody else, by the name of the file in `public/assets/`. Do this after changing what somebody wears
- `node tools/wounds.mjs castle`: close-ups of cut thralls in `.shots/`
- `node tools/shots.mjs '[{"out":"name","view":"close","t":[0,0.13,0.6]}]'`: frame sheets in `.shots/`
- `node tools/pack-assets.mjs`: repacks the animation clips from `assets-src/`
- `node tools/gif.mjs close 1`: records the skill as a GIF in `media/` (view, speed)
- `npm run characters`: builds Tace, the crypt thrall and all the people (`tools/build-characters.mjs`: outfit + head/hands + apron, cap, hair, straps, wraps, irons). `node tools/build-characters.mjs tace` builds only her
- **What moves on her**: the cloth on her hip is `src/fx/Skirt.ts`, her hair `src/fx/Hair.ts`, her feather mantle `src/fx/Mantle.ts` (*Mantle* in the test room takes it off)
- **How she stands** is made in code, not a downloaded clip: the numbers are in `src/game/stances.ts`, when she changes and what she does to pass the time at the top of `src/game/poise.ts`
- `npm run textures`: packs their textures and derives the wear masks (`tools/build-textures.mjs`)
- **Places**: `castle` and `room` for the test room, and those of the story by day and by night. Light, fog, grade and layout are in `src/looks/looks.ts`, the shared stonework, ground, water, fire and mist in `src/looks/kit.ts`
- `node tools/build-environment.mjs`: fetches and packs the scanned ground, stone and props for the looks
- **Tune the look** of the characters (leather, dirt, blood, rot, tears) in `src/fx/characters.ts`
- `flatpak run org.blender.Blender -b --factory-startup --python "$PWD/tools/blender/build_props.py"`: rebuilds the dagger and hood

Plans: [what comes next](docs/game-plan.md), written so that cloud agents can build it task by task, [sound](docs/sound-plan.md), [walking](docs/walking-plan.md), [a story](docs/story-plan.md) (a vampire among thieves who fake vampires, being built) and [dismemberment](docs/dismemberment-plan.md)

The checks and capture tools (`tools/browser.mjs`) start the dev server themselves if none is running and expose only the discrete GPU (`GPU=1002:73df!`); change `GPU` on another machine, or set `SOFT=1` to draw with the processor.

Fonts: Cinzel and EB Garamond, SIL Open Font License, licences next to them in `public/assets/fonts/`. Ground, stone and scanned props: CC0 by Poly Haven (polyhaven.com). Sounds: CC0 from OpenGameArt, listed in `assets-src/sounds/SOURCES.md`. Characters and animation, all CC0 by Quaternius (licences in `assets-src/quaternius/`): Universal Animation Library 1 and 2, Modular Character Outfits - Fantasy, Universal Base Characters.
