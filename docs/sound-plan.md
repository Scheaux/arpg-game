# Sound plan

Status: steps 1 to 4 are built. Fights, feet, voices and the place can be heard; most of her skills are still silent. The owner has listened to steps 1 and 2 ("okay"), **but not yet to 3 and 4:** `/sounds.html` has them all.

Written like [game-plan.md](game-plan.md): each step can be done from this file by an agent that starts from a fresh clone, one step per session. Read "Working without a graphics card" and "Rules" there first. They hold here too.

**The aim:** every blow has weight, she can hear a thrall behind her, and the castle feels cold and empty. Sound follows the picture and never the other way round. It is not allowed to change the game or slow it down.

**Agents cannot hear.** They can measure loudness, timing and pitch, and that is what the checks do. Whether something sounds *good* only the owner can say. So step 1 builds a page to listen to and compare sounds, and every step ends with a short list of what to listen for.

| | Step | Needs | Can run beside | Status |
|---|---|---|---|---|
| 1 | [Foundation](#step-1-foundation) | nothing | nothing: do it alone | built |
| 2 | [Blades and hits](#step-2-blades-and-hits) | 1 | 3, 4 | built |
| 3 | [Bodies: feet, voices, falls](#step-3-bodies-feet-voices-falls) | 1 | 2, 4 | built |
| 4 | [The place](#step-4-the-place) | 1 | 2, 3 | built |
| 5 | [Her skills](#step-5-her-skills) | 2 | 3, 4 | ready |
| 6 | [The mix](#step-6-the-mix) | 2 to 5 | nothing | ready |
| 7 | [Music](#step-7-music) | 6 | | needs a decision |

After steps 1 and 2 the game already sounds like a fight. That is a good moment to listen and change direction.

## What we start from

- `World.onEvent(name)` already fires at most of the right moments, on the right 1/120 s step: `swing`, `slash`, `sever`, `limb`, `claw`, `hurt`, `fall`, `rise`, `notice`, `release`, `vanish`, `dagger`, `teleport`, `throw`, `knife`, `clink`, `roll`, `through`, `cuts`, `flash`, `land`, `apart`. It says *what*, but not *where* or *how hard*.
- Missing: feet touching the ground, bodies and parts landing, voices.
- `record()` in `main.ts` borrows `onEvent` to put marks on the Timeline, and `seek()` plays hundreds of steps at once. Both must stay silent.
- Measured in a fight against five thralls: about four events a second, never more than four within a tenth of a second, and 53 of her steps in 30 s. 32 sounds at once are plenty.
- Measured in the Chrome the checks use: Web Audio runs without a sound card, Opus and Vorbis files decode, and 32 sounds with a filter and a place each take about 3% of one core, beside the game and not inside its frame. The same mix rendered twice differs in the last digits, so **checks compare which sounds were played and when, never the samples.**

## Decisions

Defaults, all easy to change. Change them here before step 1 starts.

| Question | Default |
|---|---|
| Library | None. Web Audio directly, about 200 lines. howler.js would add little to that |
| Style | Real recordings, dry and close, a little darker than real. No cartoon swooshes |
| Her voice | Breath and effort only, no words, and rare |
| Thralls | Groans and rasping breath. Eight of them must not become a choir: two voices at once at most |
| Gore | Wet sounds follow the gore setting: Full has all, Blood only no bones, Off neither |
| Starts | On, at 70%. Browsers allow sound only after a click or a key, so it begins with the first one |
| Controls | A volume slider and mute (M) in the settings, both remembered |
| Download | At most 3 MB, loaded after the first picture is there |
| Music | None until step 7 |

## Where the sounds come from

**The repository is public, so every file in it is given away again. Only CC0 is allowed**, as for the models and textures. That rules out everything that is not marked CC0 on [OpenGameArt](https://opengameart.org), and bundles like Sonniss GDC, which come with a licence of their own.

**OpenGameArt alone is enough.** These were downloaded and measured on 23 December 2026; each page said CC0. What is really used is listed in `assets-src/sounds/SOURCES.md`.

| For | Entry (`opengameart.org/content/...`) | What is in it |
|---|---|---|
| Blade through the air | none | made in code by `tools/build-sounds.mjs`: `swishes-sound-pack` is a hum, `20-sword-sound-effects-attacks-and-clashes` scrapes like metal |
| | `50-rpg-sound-effects` (Kenney) | 2 knife slices, 3 knives drawn, 1 chop |
| Hits, flesh, bone | `impact` | 2 on meat, 1 each on metal, stone, wood, all .5 s |
| | `squish-sounds-effects` | 5 short wet ones |
| | `2-wooden-squish-splatter-sequences` | 8 and 7 s in one piece: single cracks are cut out of them. (`ripping-into-meat` hisses: not used) |
| Thrall voices | `zombies-sound-pack` | 24, .3 to 1.6 s: enough for groan, rasp, grunt and death |
| | `80-cc0-creature-sfx` | 5 grunts, 5 hurt, 7 monster, 1 breath |
| Her voice | `female-rpg-voice-starter-pack` | 3 voices with 3 attacks and 3 hurt each. Leave out the spoken spell names |
| Feet | `fantozzis-footsteps-grasssand-stone` | 6 on stone, 6 on sand, left and right |
| | `50-rpg-sound-effects` (Kenney) | 10 more |
| Cloth, leather, falling | `50-rpg-sound-effects`, `80-cc0-rpg-sfx` | 4 cloth, 2 belts, 1 leather dropped, 4 stones, 3 metal, 5 wood |
| Wind | `wind1` | 2 of 60 s, very quiet: raise by about 20 dB |
| Fire | `fireplace-sound-loop`, `fire-crackling` | 23 s and 3.6 s |
| Far away | `chain-winch-sounds`, `loopable-dungeon-ambience` (not used) | 9 chains, one hum of 94 s |
| | `crow`, `crow-caw` | One crow each |
| Deep thumps, risers, frozen time | made with `ffmpeg` | ours |

- `footsteps-leather-cloth-armor` offers CC0 *or* OGA-BY. Not needed, so leave it out.
- The site asks for ten seconds between two requests (`robots.txt`): fetch one after the other, and only what is not there yet.
- The owner has allowed `opengameart.org` in the network settings of the Default environment. In another environment that has to be done again.
- The websites of Kenney and Sonniss turn automatic downloads away, and so does the search of Freesound. An agent must not try to get around that. If something is missing, the owner can download it in a browser and add it.
- The sound packs on npm are clicks and swooshes for interfaces and videos, and do not fit.

`tools/build-sounds.mjs` (step 1) does for sound what `build-environment.mjs` does for stone:

- Reads a list of source, file, licence and page address. Originals are in `assets-src/sounds/`, only those that are used. Anything whose licence is not CC0 stops it.
- With `ffmpeg`: cuts silence from the start so that the sound begins within 5 ms, mono for everything that has a place, 48 kHz, evens out loudness within a group, fades the end. Most of these files are as loud as they can be, and turning stereo into mono with `-ac 1` pushed them up to 3 dB over the limit: turn them down first.
- Writes `public/assets/sound/*.ogg` (Opus, 64 kbit/s, 96 for the surroundings) and `assets-src/sounds/SOURCES.md` with where each one is from.
- Every sound that is heard often has 4 to 6 versions. The same one is never played twice in a row.

## How it works

```
World ── event(name, where, how hard) ──> list of this frame ──> Sound ──> loudspeaker
 (fixed steps, knows nothing of sound)      (main.ts, only while      (picks a version, place,
                                             the game really plays)     pitch; Web Audio)
```

- **The simulation does not know about sound.** `onEvent` gets two more, optional values: a place and a strength from 0 to 1. `main.ts` collects events while it plays and hands them over once per frame. In `seek`, `record` and on `?test` pages the list is thrown away.
- **Sound never asks the simulation for random numbers.** It has its own.
- **Place:** left and right come from where it is on the screen, at most 70% to one side. Volume comes from the distance to *her*, not to the camera: full within 3 m, gone at 18 m. Through a wall (`Level.clear`) it is duller.
- **Four groups** with a volume each: blows, bodies, place, music. A limiter at the end, so that Thousand Cuts does not distort.
- **32 voices.** When they run out, the quietest one goes. Each sound also has a limit of its own and a shortest gap between two.
- **Blows duck the rest:** the surroundings drop by 4 dB for .2 s when a killing blow lands.
- **Time:** at ½ speed sounds play at ½ speed, deeper. Below ¼ only new ones start and nothing loops. Pause, a hidden tab and the Cut mode stop everything within 50 ms. The freeze on a hit does *not* stop the sound: the crack rings on while the picture stands, which is what gives it weight.

| New file | What |
|---|---|
| `src/sound/Sound.ts` | Loading, voices, groups, limiter, volume. Nothing about this game |
| `src/sound/sounds.ts` | The table: event, files, volume, spread in pitch, limit, gap, group. **All tuning happens here** |
| `src/sound/place.ts` | Wind, fires, echo |
| `tools/build-sounds.mjs` | Fetches and packs |
| `sounds.html` | The page to listen to (not part of the game) |

## Rules for every step

- No new cost in the simulation, and at most .1 ms per frame on the page outside of it.
- With the sound off, or before the first click, nothing is played, and nothing piles up to be played later.
- A missing or broken file means one warning and silence, never a stopped game.
- Every step gets its own file in `tools/checks/`. The game with sound has to give bit for bit the same as without.

## Step 1: foundation

**Goal:** one sound (`slash`) works from end to end, and adding another is one line in a table.

1. `onEvent(name, at?, power?)`. Give both at every place that fires one. `record()` and existing checks keep working unchanged.
2. `Sound.ts` with everything under "How it works", and `sounds.ts` with a first entry.
3. `tools/build-sounds.mjs` with the first files.
4. Volume slider and M in the bottom bar. The hint line and README.
5. **`sounds.html`**: every sound in the table with a button for each version, its volume and a graph, a button that plays it ten times the way the game would, and a "not this one" tick. The ticks can be copied as text, for the owner to paste into a session.
6. `lab.sound.log`: what was played, when, where, how loud. The checks read it.

**Done when** (`tools/checks/sound.mjs`)

- a slash is heard in the same frame its event fires, once, on the side where it is on the screen
- `seek`, `record`, pause, a hidden tab and mute play nothing
- before the first click nothing plays, and afterwards nothing is made up for
- 200 events in one frame stay within 32 voices, and the mix stays under -1 dB
- the same version is never played twice in a row
- a file that does not exist gives one warning and the game goes on
- `seek(3)` gives the same with sound on and off

**Built.** `tools/checks/sound.mjs`, on the real page with real clicks and keys. One event takes about .03 ms. What turned out differently:

- **The originals that are used are in the repository** (1.6 MB in `assets-src/sounds/`), so the script downloads nothing. It only cuts, levels and packs, and gives the same files every time. New originals are added by hand: put them into the folder of their author, and list the author in `SOURCES`.
- `src/sound/files.json` is written by the script. It says when each file is loudest, so that a sound can be started early enough to be loudest on time.
- Files are unpacked before the first click, by an `OfflineAudioContext`. An ordinary one may not exist before that without a warning.
- M also works while the volume slider was used last: the slider gives the focus back.
- The class is called `Mixer`, because `Sound` is an entry in the table.
- The script must not empty its folder first. A running dev server then stops serving the files until it is restarted.

## Step 2: blades and hits

The most important step. A blow is **three layers**: the blade through the air, the hit, and what the hit does.

| Event | Sound |
|---|---|
| `swing` | Blade through the air. A different one for each of the three blows, rising in weight. Its loudest moment lies on the hit (`hit` in `slash.ts`), so it starts early enough for that. If nothing is hit, this is all there is |
| `slash` | Blade into cloth and flesh, short and dry, with a low thump under it. Strength from the damage. Several thralls in one blow: one hit, a little louder, not several |
| `sever` | The killing blow: a crack, then wet, and the deepest thump in the game |
| `limb` | Bone, shorter and higher than `sever` |
| `clink` | A knife or blade on stone |
| `claw` | An arm through the air, dull, so she can hear it coming before it hits |
| `hurt` | A thud on leather, and her breath |

**Done when** each of them plays exactly once per event, the loudest moment of each swing is within 10 ms of its hit, `sever` measures louder than `slash` and `slash` louder than `swing`, and gore on Off plays neither wet sounds nor bones.

**Built.** `tools/checks/blades.mjs` writes the mix to memory and measures it. 192 kB for 59 files. What turned out differently:

- **The blade through the air is made in code.** One of the two packs was a hum at 250 Hz, the other scraping metal. Noise through a moving filter can also be loudest exactly on the hit. Each blow is deeper than the last: 2.4, 1.7 and 1.1 kHz.
- `ripping-into-meat` hisses all the way through and is not used.
- Long recordings cut short were blocks of noise. They now die away within a tenth of a second (`DIES` in the script), which is what makes them a hit.
- `claw` comes when he begins, long before his arm moves. The sound has an event of its own, `swipe`, .16 s before his hand arrives. A blow that stops him also stops the sound.
- A roll or a fall silences a blow that has not been struck yet.
- `sever` only exists with gore on Full, because otherwise nothing is cut. With less, a killing blow sounds like a very hard hit.
- Impale's cut and the cuts of Thousand Cuts can be heard already, since they send the same events. The rest of the skills is step 5.

**Listen for:** does the third blow feel heavier than the first? Is a miss clearly different from a hit with closed eyes? Is it still pleasant after a minute of holding the button?

## Step 3: bodies: feet, voices, falls

- **Feet.** New event `step`, from the height of the foot bones: up above 16 cm, then down below 12 cm (measured, works for running). For her and for walking thralls. Three grounds from her position: stone in the chapel and on the bridge, earth in the graveyard, and puddles where the floor is wet if that can be read cheaply. Hers are quiet, because she is an assassin; theirs drag. A crawler scrapes with every pull.
- **Voices.** On `notice` a groan, before a strike a rasp, when hit a short grunt, at death a last breath, and now and then one while standing around. A fixed pitch per thrall (by his number, within 12%), so that eight sound like eight. The head being off means no voice.
- **Falling.** New event `drop`, when a solid that fell faster than 1.5 m/s is stopped by the ground, with its mass and speed as strength. Bodies thud, arms slap, heads knock. At most three in a tenth of a second.
- **Her.** Cloth and leather when she starts and stops running, breath when she gets hurt. Below 35 health a heartbeat, together with the red edge that is already there. Falling and getting up.

**Done when** her steps match her feet within one frame at every speed, nobody steps while standing, rolling or lying, there are never more than two voices, a body that lies still makes no sound, and both new events cost nothing measurable.

**Built.** `tools/checks/bodies.mjs`. The feet are in `src/game/feet.ts`, falling is in `Pieces.land`. What turned out differently:

- **Height alone does not find a step.** Walking slowly she hardly lifts her feet, and pushing off lifts them as much as stepping does. A foot is down when it is low *and* has stopped coming forward. Her steps match her feet within 17 ms from 1.5 to 5.4 m/s.
- **Thralls limp**, because their clip does: one foot steps (`step`), the other is pulled along (`drag`).
- **Voices have ranks:** a death goes before a cry of pain, that before a rasp, that before a groan. The third one is not heard, or silences a lesser one. A thrall has one throat, so his own new voice replaces his old one.
- Whether the head is off is counted from the vertices that are left, because the collar belongs to the chest.
- No puddles: nothing in the game knows where the floor is wet.
- A crawler scrapes with each pull of his arms.

**Listen for:** can you tell where a thrall is that you cannot see? Do the steps get on your nerves?

## Step 4: the place

- **Wind**, two loops of different length that never line up, stronger on the bridge, with gusts that also move with where she is.
- **Fires**: the two fire pits and the candles on the altar, only the three nearest, with their real places from `castle.ts`.
- **Echo**: a short impulse made in code, not a file. Stone and long in the chapel, open and short outside, crossing over within a second on the way through the gate.
- **Far away**, every 20 to 60 s: a chain, a crow, a door, a stone falling into the drop beside the bridge.
- The other looks get only a wind of their own. The test room is silent.

**Done when** loops have no click where they begin again (measured), walking from the chapel to the graveyard has no jump louder than 1 dB per frame, changing the look stops the old sounds, and the surroundings stay at least 12 dB below a hit.

**Built.** `tools/checks/place.mjs`, code in `src/sound/place.ts` with one entry per look in `PLACES`. What turned out differently:

- The loops carry .1 s of themselves at both ends. Packing changes the first and last milliseconds of a file, and this way the seam never touches them.
- The positions of the fires come from `FIRES` in `castle.ts`, the same list that draws them.
- The crackling is strewn over the fire when the file is built, so one fire is one voice.
- The heartbeat, the idle groans and the cloth of step 3 live here too: they come from a state and not from an event.
- Going to another place ends every sound (`sound.hush()` in `leave()` in `main.ts`), and it gets a `Place` of its own.
- **After changing `src/`, restart the dev server before running the checks.** It otherwise serves an edited file under two addresses, and a check that imports it gets a second copy with counters of its own.

**Listen for:** is it better with than without? Switch it off after five minutes and see whether you miss it.

## Step 5: her skills

| Skill | Sound |
|---|---|
| Impale (Q) | `release` the dagger leaves · `vanish` air pulled inwards · `dagger` into him · `teleport` the same backwards and out |
| Knives | `throw` small and quick · `knife` a short stab · the knife coming back, very quiet |
| Shadow Step (Space) | `roll` cloth, and a breath of dark air · `through` a cut in passing |
| Thousand Cuts (R) | `cuts` everything is sucked away: the place goes dull and quiet within .15 s · `flash` one clean blade each, each a little higher than the last · `land` **real silence** · `apart` everything at once, the loudest moment in the game, and the place comes back |
| All | A soft tone when the cooldown of R is over |

**Done when** the place is at least 20 dB quieter while time stands still, `land` is followed by silence until `apart`, and stopping it at any moment (mode, reset, look) brings everything back to normal.

**Listen for:** Thousand Cuts. If one sound in this game deserves extra rounds, it is this one.

## Step 6: the mix

All sounds exist now, and it is about how they sit together. One minute of a scripted fight is rendered to a file with `OfflineAudioContext` (`tools/mix.mjs`), with a picture of its loudness over time.

**Done when** the fight measures -18 LUFS ±1, peaks stay under -1 dB, no group hides another (blows at least 6 dB over bodies at their events), and everything together is under 3 MB. The owner gets the file to listen to, without having to start the game.

## Step 7: music

Not ready to start. It needs the owner's answers: is there any at all? Path of Exile 2 mostly has quiet, dark surfaces that thicken in a fight. A cheap version of that is two loops of the same length, calm and fight, crossing over with the number of thralls that are after her (`mind.after`). Good CC0 music of that kind is rare, so this may mean writing or buying it. Bought music usually may not lie in a public repository.

## Risks

| Risk | What we do about it |
|---|---|
| It sounds bad, and no agent notices | The page to listen to in step 1, the lists to listen for, few sounds per step |
| The flesh and the voices turn out to be poor | There are plenty of candidates, but nobody has listened yet. Layers help: a vegetable snap, wet cloth and a low thump make a better cut than most recordings of one. For voices, one good recording at different pitches |
| Firefox starts sound late or not at all | Start it in the first click or key itself, not after a wait. The checks only run Chrome, so the owner tries this after step 1 |
| The same sound again and again | 4 to 6 versions, never the same twice, pitch ±6%, volume ±2 dB |
| The first blow is silent because files are still loading | Load blows first. Events before that are dropped, not saved up |
| Sound and picture drift apart | Everything starts from events of the same frame. Nothing longer than 2 s except loops |

## For the owner

Answer these whenever you like; the defaults hold until then.

1. **Should thralls be scary or sad?** Default: sad and tired until they notice her, then rasping.
2. **Do you want to hear her voice?** Default: breath only.
3. **Music?** See step 7.
