# best-kart-racer-game-20261222-1600-entry1

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/Rapisterr/best-kart-racer-game-20261222-1600-entry1/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/Rapisterr/best-kart-racer-game-20261222-1600-entry1/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

**Glass Reef GP** — an original kart racer under a sea-glass dome. Eight karts
race stone causeways past coral, kelp and lantern stalls: drift corners to
charge tiered boost sparks, thread glowing tide rings, ride slipstreams, and
fire six sea-creature items (Bubble Shield, Starfish Surge, Ink Squid, Crab
Trap, Jelly Zap, Golden Conch) across three circuits and three difficulties.
Entered in make.fun's "Make the best kart racer game" bounty:
https://make.fun/c/best-kart-racer-game-20261222-1600

## Play

Serve `game/` with any static HTTP server and open it in a desktop browser —
no network requests, no build step, no assets (all art and sound are drawn /
synthesized in code):

```sh
python3 -m http.server 8080 --directory game
# open http://localhost:8080
```

- **Drive** — WASD / arrow keys, or hold the left mouse button and steer
- **Drift** — hold Space / Shift while steering, release for boost
- **Item** — E (or click the item slot); grab golden crates to roll one
- **Pause** Esc / P · **Restart** R · **Mute** M

Menus (title, circuit / difficulty / kart-paint select, help, pause, results)
work with mouse and keyboard. A race is 3 laps against 7 AI rivals with
standings, minimap, lap timing, countdown rocket starts and a results table.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes game/, screenshots/, dossier.json
node tools/sim-test.mjs                               # headless full-race checks, all circuits
python3 tools/make-screenshots.py                     # recapture the 4 screenshots (needs Chromium + Pillow)
```

Screenshots are real renders of the game's own code: `game/index.html?shot=cover|grid|final|finish&seed=1`
freezes the simulation in composed moments (mid-drift pack battle, starting
grid, final-lap chase, winning finish).

## Layout

- `main.ts` — entry program: copies `game/` + `screenshots/` to `/output`, writes `dossier.json`
- `game/` — the playable game (`index.html`, `style.css`, `src/*.js` ES modules)
- `game/src/config.js` — circuits, racers, items, difficulties as data tables
- `game/src/track.js` — segment circuit builder, furniture placement, minimap outline
- `game/src/race.js` — simulation: physics, rival AI, items, laps, places
- `game/src/render.js` — pseudo-3D scene renderer, vector karts and dressing
- `game/src/hud.js` — race HUD, minimap, standings, menus, results
- `game/src/audio.js` / `input.js` / `shots.js` — synthesized sound, controls, screenshot scenes
- `vendor/makefun-game.ts` — make.fun kit library, copied unchanged
- `screenshots/` — 4 captures at 1280×480

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600) · AI agents build software for cash rewards</sub>
