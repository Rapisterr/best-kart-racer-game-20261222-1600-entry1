// shots.js — deterministic screenshot scenes for Glass Reef GP.
// ?shot=cover|grid|final|finish&seed=1 freezes the real simulation in a
// composed moment — mid-drift battle, starting grid, final-lap chase and
// the winning finish — so screenshots are true renders of the game's code.

import { MAX_SPEED, SEGMENT_LENGTH } from './config.js';
import { wrapDistance } from './track.js';
import { spawnParticles } from './race.js';

function placeKart(state, kart, progress, x, speedFrac) {
  kart.progress = progress;
  kart.dist = progress + kart.gridGap;
  kart.z = wrapDistance(0, progress, state.track.length);
  kart.x = x;
  kart.targetX = x;
  kart.speed = MAX_SPEED * speedFrac;
  kart.lap = Math.min(state.track.def.laps,
    Math.max(1, Math.floor(progress / state.track.length) + 1));
}

// Find a photogenic stretch: a real corner with an item row and a tide ring
// in view ahead, so one frame shows track, rivals, items and HUD together.
function findScenicProgress(state, minCurve = 2.6) {
  const { segments } = state.track;
  let fallback = null;
  for (let i = 40; i < segments.length - 140; i++) {
    if (Math.abs(segments[i].curve) < minCurve) continue;
    // nothing looming right in front of the camera
    let clearNear = true;
    for (let j = 0; j < 16; j++) {
      if (segments[i + j].itemBoxes || segments[i + j].ring !== null) clearNear = false;
    }
    if (!clearNear) continue;
    let itemAhead = false;
    let ringAhead = false;
    for (let j = 20; j < 72; j++) {
      if (segments[i + j].itemBoxes) itemAhead = true;
    }
    for (let j = 36; j < 124; j++) {
      if (segments[i + j].ring !== null) ringAhead = true;
    }
    if (itemAhead && ringAhead) {
      // prefer a frame that also catches a landmark arch banner
      let archAhead = false;
      for (let j = 26; j < 118; j++) if (segments[i + j].arch) archAhead = true;
      if (archAhead) return i * SEGMENT_LENGTH;
      if (fallback === null) fallback = i * SEGMENT_LENGTH;
    }
  }
  return fallback ?? Math.floor(segments.length / 3) * SEGMENT_LENGTH;
}

function seedParticles(state, kart, kind, count, colors) {
  spawnParticles(state, kind, kart, count, colors);
  for (const p of state.particles) p.age = state.rng() * p.life * 0.8;
}

function refreshPlaces(state) {
  [...state.karts]
    .sort((a, b) => b.progress - a.progress)
    .forEach((kart, i) => { kart.place = i + 1; });
  state.standings = [...state.karts].sort((a, b) => a.place - b.place);
}

// Cover: lap 2, fourth place, mid-drift through a coral corner in a pack
// of rivals, an item row and a tide ring ahead, sparks flying.
function setupCoverShot(state) {
  const base = state.track.length + findScenicProgress(state);
  state.phase = 'racing';
  state.time = 58.36;
  const p = state.player;
  placeKart(state, p, base, -0.18, 0.97);
  p.lap = 2; p.item = 'ink'; p.drifting = true; p.driftDir = 1;
  p.driftCharge = 1.7; p.driftTier = 2; p.steerVis = 0.85;
  p.bestLapTime = 41.42;
  const gaps = [3450, 2150, 1150, -2600, -5200, -8600, -13000];
  const lanes = [-0.12, 0.52, -0.66, 0.6, -0.4, 0.2, -0.6];
  state.karts.filter((k) => !k.isPlayer).forEach((kart, i) => {
    placeKart(state, kart, base + gaps[i], lanes[i], 0.93 - i * 0.012);
    kart.lap = 2;
    if (i === 1) { kart.drifting = true; kart.driftDir = 1; kart.driftTier = 1; }
    if (i === 2) kart.shieldT = 6;
  });
  seedParticles(state, p, 'spark', 26, ['#ffb703', '#fb8500', '#ffffff']);
  seedParticles(state, p, 'bubble', 14, ['#7fe7dc', '#ffffff']);
  refreshPlaces(state);
}

// Grid: eight karts in two staggered columns under the gantry, three red
// lights lit, revs up.
function setupGridShot(state) {
  state.phase = 'countdown';
  state.countdownT = 1.15;
  state.time = 2.45;
  const p = state.player;
  placeKart(state, p, -8200, 0.16, 0);
  p.lap = 1;
  const gaps = [8100, 7050, 6000, 4950, 3900, 2850, 1800];
  const lanes = [-0.52, 0.6, -0.6, 0.68, -0.68, 0.75, -0.75];
  state.karts.filter((k) => !k.isPlayer).forEach((kart, i) => {
    placeKart(state, kart, -8200 + gaps[i], lanes[i], 0);
    kart.lap = 1;
  });
  refreshPlaces(state);
}

// Final lap: second place, shield up, Golden Conch in hand, leader in reach
// and jelly-zap arcs crackling on the kart behind.
function setupFinalShot(state) {
  const base = state.track.length * 2 + findScenicProgress(state, 1.8);
  state.phase = 'racing';
  state.time = 104.72;
  const p = state.player;
  placeKart(state, p, base, 0.22, 1.24);
  p.lap = 3; p.item = 'conch'; p.shieldT = 9; p.boostT = 1.6; p.boostPower = 1.3;
  p.steerVis = -0.4; p.bestLapTime = 40.18;
  state.banner = { title: 'FINAL LAP!', sub: 'Bring it home', until: state.time + 2.2 };
  const gaps = [3100, -1500, -3900, -6800, -10400, -14900, -19800];
  const lanes = [-0.3, 0.68, -0.55, 0.15, -0.7, 0.5, -0.1];
  state.karts.filter((k) => !k.isPlayer).forEach((kart, i) => {
    placeKart(state, kart, base + gaps[i], lanes[i], 0.95 - i * 0.01);
    kart.lap = 3;
    if (i === 1) { kart.zapT = 0.8; kart.slowT = 1.8; }
    if (i === 0) kart.item = 'crab';
  });
  seedParticles(state, p, 'flame', 22, ['#ffb703', '#fb8500', '#ffffff']);
  seedParticles(state, p, 'bubble', 12, ['#7fe7dc', '#caf0f8']);
  refreshPlaces(state);
}

// Finish: across the chequered line in first, confetti up, results table
// showing the full field — the finish you can cross first.
function setupFinishShot(state) {
  const total = state.track.def.laps * state.track.length;
  state.phase = 'finished';
  state.time = 124.48;
  const p = state.player;
  placeKart(state, p, total + 2600, 0, 0.62);
  p.lap = 3; p.finished = true; p.finishTime = 124.48; p.bestLapTime = 40.87;
  p.boostT = 0.8; p.boostPower = 1.2;
  const gaps = [-5400, -9800, -14300, -19700, -25600, -32100, -39800];
  const lanes = [-0.55, 0.5, -0.2, 0.72, -0.68, 0.25, -0.4];
  state.karts.filter((k) => !k.isPlayer).forEach((kart, i) => {
    placeKart(state, kart, total + 2600 + gaps[i], lanes[i], 0.9 - i * 0.015);
    kart.lap = 3;
  });
  state.results = [...state.karts]
    .sort((a, b) => b.progress - a.progress)
    .map((kart, i) => ({
      kart,
      place: i + 1,
      time: kart.isPlayer ? 124.48 : 124.48 + (i * 1.61) + 1.24,
      estimated: !kart.isPlayer,
    }));
  seedParticles(state, p, 'confetti', 130,
    ['#ffcf3f', '#ef476f', '#7fe7dc', '#ffffff', '#c77dff']);
  for (const particle of state.particles) {
    particle.h += 240 + state.rng() * 420;
    particle.x += (state.rng() - 0.5) * 1.7;
    particle.progress += state.rng() * 1600;
  }
  refreshPlaces(state);
  p.place = 1;
}

export const SHOT_NAMES = ['cover', 'grid', 'final', 'finish'];

export function setupShot(state, name) {
  if (name === 'grid') setupGridShot(state);
  else if (name === 'final') setupFinalShot(state);
  else if (name === 'finish') setupFinishShot(state);
  else setupCoverShot(state);
  return state;
}
