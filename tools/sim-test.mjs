// sim-test.mjs — headless full-race check for Glass Reef GP.
// Drives the player kart with a simple autopilot on every circuit and
// difficulty, and asserts the race completes with sane places and times.
// Run: node tools/sim-test.mjs

import { TRACKS, DIFFICULTIES, PLAYER_PAINTS, clamp } from '../game/src/config.js';
import { buildTrack, findSegment } from '../game/src/track.js';
import { createRace, updateRace } from '../game/src/race.js';

let failures = 0;
function check(label, condition) {
  console.log(`${condition ? 'PASS' : 'FAIL'}  ${label}`);
  if (!condition) failures++;
}

for (const trackDef of TRACKS) {
  for (const difficulty of DIFFICULTIES) {
    const track = buildTrack(trackDef, 5);
    const state = createRace({
      track, difficulty, playerPaint: PLAYER_PAINTS[0], seed: 5,
    });
    const dt = 1 / 60;
    let steps = 0;
    let itemsUsed = 0;
    let rings = 0;
    while (state.phase !== 'finished' && steps < 60 * 600) {
      const seg = findSegment(track, state.player.z);
      const targetX = clamp(-seg.curve * 0.08, -0.5, 0.5);
      const input = {
        up: state.phase === 'racing',
        down: false,
        left: state.player.x > targetX + 0.06,
        right: state.player.x < targetX - 0.06,
        drift: Math.abs(seg.curve) > 3.4,
        itemPressed: Boolean(state.player.item),
      };
      const events = updateRace(state, input, dt);
      for (const e of events) {
        if (e.type === 'itemUse' && e.kart.isPlayer) itemsUsed++;
        if (e.type === 'ring') rings++;
      }
      steps++;
    }
    const label = `${trackDef.name} / ${difficulty.name}`;
    check(`${label}: race finishes`, state.phase === 'finished');
    check(`${label}: results for 8 karts`, state.results?.length === 8);
    check(`${label}: player place 1-8`,
      state.player.place >= 1 && state.player.place <= 8);
    check(`${label}: race time sane (${state.time.toFixed(1)}s)`,
      state.time > 75 && state.time < 300);
    check(`${label}: no NaN progress`,
      state.karts.every((k) => Number.isFinite(k.progress) && Number.isFinite(k.x)));
    console.log(`      player P${state.player.place}, items used ${itemsUsed}, tide rings ${rings}, best lap ${state.player.bestLapTime.toFixed(2)}s`);
  }
}

if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
console.log('All simulation checks passed.');
