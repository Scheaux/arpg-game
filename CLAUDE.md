# ARPG

Browser action RPG demo in three.js (TypeScript, Vite), modelled on Path of Exile 2. Looks and animation come first. Controls and tools: `README.md`. What to build next: `docs/game-plan.md`; read its "Working without a graphics card" and "Rules" before changing anything in `src/`.

## Commands

- `npm ci` if `node_modules` is missing
- `npm run typecheck`, `npm run build`
- `node tools/check.mjs` checks the running game; add names from `tools/checks/` to run only those. Up to 3 minutes without a graphics card, so use a timeout of 10 minutes or the background. `npm run check:slice` checks the slicer
- `node tools/shots.mjs '[...]'` draws frame sheets into `.shots/`. Look at them after every change to a pose, an effect or the camera

The tools start the dev server when it is not running, and work without a graphics card.

## Rules

- The simulation is deterministic: fixed 1/120 s steps, seeded random numbers, no clock, everything reset in `World.reset()`. `seek(t)` replays from zero and must give the same result
- Must work on WebGL as well as WebGPU. The owner plays in Firefox, which means WebGL. Materials in TSL only
- No joint may jump, no pause between actions, no new cost per frame when a skill is not in use
- Every new behaviour gets a check in its own file in `tools/checks/`. Never loosen an existing check to make it pass
- Say plainly in the pull request what could not be tried without a graphics card (speed, feel)
