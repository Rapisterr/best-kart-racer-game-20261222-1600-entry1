// race.js — Glass Reef GP simulation: kart physics, rival AI, items, laps.
// Pure state + update; rendering and sound subscribe through the events list
// each update returns, so the same simulation drives play and screenshots.

import {
  MAX_SPEED, SEGMENT_LENGTH, RACERS, ITEMS, ITEM_IDS, makeRng, clamp, overlap,
} from './config.js';
import { findSegment, wrapDistance, upcomingCurve } from './track.js';

const ACCEL = MAX_SPEED / 3.4;
const BRAKE = MAX_SPEED / 1.1;
const OFFROAD_LIMIT = MAX_SPEED * 0.34;
const KART_WIDTH = 0.42;               // in road half-widths, for collisions
const DRIFT_TIERS = [0.7, 1.45, 2.3]; // seconds of drift per boost tier

// ------------------------------------------------------------------- setup
function makeKart(def, slot, track) {
  const row = Math.floor(slot / 2);
  const col = slot % 2;
  const gridGap = 1000 + row * 1500;   // distance from grid slot to the line
  return {
    id: slot,
    name: def.name, paint: def.paint, trim: def.trim,
    helmet: def.helmet, suit: def.suit,
    isPlayer: slot === 7,
    skill: def.skill, aggression: def.aggression,
    x: col === 0 ? -0.46 : 0.46,
    z: wrapDistance(0, -gridGap, track.length),
    gridGap,
    dist: 0,                 // travelled from the grid slot
    progress: -gridGap,      // 0 at the start line, laps * length at finish
    speed: 0,
    lap: 1, place: slot + 1,
    item: null, rouletteT: 0, rouletteItem: null,
    shieldT: 0, spinT: 0, slowT: 0, invulnT: 0,
    boostT: 0, boostPower: 1,
    drifting: false, driftDir: 0, driftCharge: 0, driftTier: 0,
    steerVis: 0, offroad: false, slipT: 0, slipstream: false,
    targetX: col === 0 ? -0.46 : 0.46, laneTimer: 0, itemTimer: 0,
    finished: false, finishTime: 0, lapStart: 0, lastLapTime: 0, bestLapTime: 0,
    lastRingKey: '', bumpCooldown: 0, zapT: 0,
  };
}

export function createRace({ track, difficulty, playerPaint, seed = 1 }) {
  const rng = makeRng(seed * 7919 + 13);
  const defs = RACERS.map((r, i) => (i === 0
    ? { ...r, paint: playerPaint.paint, trim: playerPaint.trim, helmet: playerPaint.helmet }
    : r));
  // grid order: rivals fill slots 0..6, the player starts last and hunts
  const karts = [];
  for (let slot = 0; slot < 7; slot++) karts.push(makeKart(defs[slot + 1], slot, track));
  karts.push(makeKart(defs[0], 7, track));
  return {
    track, difficulty, rng, karts,
    player: karts[7],
    phase: 'countdown',        // countdown -> racing -> finished
    countdownT: 3.6, revHeldT: 0, rocketStart: false,
    time: 0, traps: [], projectiles: [], particles: [],
    banner: null,              // {title, sub, until}
    shake: 0, inkT: 0, message: null,
    results: null, seed,
  };
}

function setBanner(state, title, sub, seconds = 2.4) {
  state.banner = { title, sub, until: state.time + seconds };
}

// ---------------------------------------------------------------- particles
export function spawnParticles(state, kind, kart, count, colors) {
  for (let i = 0; i < count; i++) {
    state.particles.push({
      kind,
      // just ahead of the kart so effects stay in frame for the player too
      progress: kart.progress + 240 + state.rng() * 500,
      x: kart.x + (state.rng() - 0.5) * 0.85,
      h: 40 + state.rng() * 160,
      vx: (state.rng() - 0.5) * 1.6,
      vh: 140 + state.rng() * 320,
      life: 0.5 + state.rng() * 0.7,
      age: 0,
      color: colors[Math.floor(state.rng() * colors.length)],
      size: 26 + state.rng() * 60,
    });
  }
}

function updateParticles(state, dt) {
  for (const p of state.particles) {
    p.age += dt;
    p.x += p.vx * dt;
    p.h += p.vh * dt;
    p.vh -= (p.kind === 'confetti' ? 260 : 520) * dt;
    if (p.kind === 'bubble') { p.vh += 900 * dt; p.h += 60 * dt; }
  }
  state.particles = state.particles.filter((p) => p.age < p.life);
}

// -------------------------------------------------------------------- items
function rollItem(state, place) {
  let total = 0;
  const weights = ITEM_IDS.map((id) => {
    const w = ITEMS[id].weight(place);
    total += w;
    return w;
  });
  let roll = state.rng() * total;
  for (let i = 0; i < ITEM_IDS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return ITEM_IDS[i];
  }
  return 'surge';
}

function grantItem(state, kart, events) {
  if (kart.item || kart.rouletteT > 0) return;
  const rolled = rollItem(state, kart.place);
  if (kart.isPlayer) {
    kart.rouletteT = 0.9;
    kart.rouletteItem = rolled;
    events.push({ type: 'roulette' });
  } else {
    kart.item = rolled;
    kart.itemTimer = 2.6 + state.rng() * (7.5 - kart.aggression * 3.2);
  }
}

function applyHit(state, victim, kind, events) {
  if (victim.finished) return;
  if (victim.invulnT > 0) { events.push({ type: 'blocked', kart: victim }); return; }
  if (victim.shieldT > 0) {
    victim.shieldT = 0;
    spawnParticles(state, 'bubble', victim, 14, ['#7fe7dc', '#caf0f8']);
    events.push({ type: 'shieldPop', kart: victim });
    return;
  }
  victim.spinT = 1.35;
  victim.speed *= 0.22;
  victim.drifting = false;
  victim.driftCharge = 0;
  spawnParticles(state, 'splash', victim, 16, ['#ffffff', '#90e0ef', victim.paint]);
  events.push({ type: 'hit', kart: victim, kind });
  if (victim.isPlayer) state.shake = Math.max(state.shake, 0.55);
}

export function useItem(state, kart, events) {
  if (!kart.item || kart.spinT > 0) return;
  const item = kart.item;
  kart.item = null;
  events.push({ type: 'itemUse', kart, item });
  if (item === 'shield') {
    kart.shieldT = 14;
  } else if (item === 'surge') {
    kart.boostT = Math.max(kart.boostT, 1.9);
    kart.boostPower = Math.max(kart.boostPower, 1.3);
    spawnParticles(state, 'flame', kart, 18, ['#ffb703', '#fb8500', '#fff3b0']);
  } else if (item === 'conch') {
    kart.boostT = Math.max(kart.boostT, 3.4);
    kart.boostPower = Math.max(kart.boostPower, 1.48);
    kart.invulnT = Math.max(kart.invulnT, 3.4);
    spawnParticles(state, 'flame', kart, 30, ['#ffd60a', '#ffffff', '#ffb703']);
  } else if (item === 'ink') {
    state.projectiles.push({
      progress: kart.progress + 900, x: kart.x,
      speed: MAX_SPEED * 1.55, owner: kart.id, travelled: 0,
    });
  } else if (item === 'crab') {
    state.traps.push({
      progress: kart.progress - 1000, x: kart.x,
      owner: kart.id, ttl: 26, armT: 1.6,
    });
  } else if (item === 'zap') {
    for (const other of state.karts) {
      if (other === kart || other.finished) continue;
      const gap = other.progress - kart.progress;
      if (Math.abs(gap) < 6500) {
        if (other.shieldT > 0 || other.invulnT > 0) {
          events.push({ type: 'blocked', kart: other });
          if (other.shieldT > 0) other.shieldT = 0;
        } else {
          other.slowT = Math.max(other.slowT, 2.3);
          other.zapT = 0.9;
          spawnParticles(state, 'spark', other, 12, ['#f72585', '#ffd60a', '#ffffff']);
        }
      }
    }
    events.push({ type: 'zap', kart });
  }
}

// ------------------------------------------------------- track furniture
// Check every segment a kart crossed this step for crates, rings and pads.
function checkFurniture(state, kart, travelled, events) {
  const { track } = state;
  const steps = Math.max(1, Math.ceil(Math.abs(travelled) / SEGMENT_LENGTH));
  for (let i = 0; i < steps; i++) {
    const z = wrapDistance(kart.z, -travelled + (travelled * (i + 1)) / steps, track.length);
    const seg = findSegment(track, z);
    if (seg.itemBoxes) {
      for (const box of seg.itemBoxes) {
        if (!box.taken && Math.abs(kart.x - box.lane) < 0.4) {
          box.taken = true;
          box.respawnAt = state.time + 7;
          grantItem(state, kart, events);
          if (kart.isPlayer) events.push({ type: 'pickup' });
          spawnParticles(state, 'bubble', kart, 8, ['#ffe9a8', '#7fe7dc']);
        }
      }
    }
    if (seg.ring !== null && Math.abs(kart.x - seg.ring) < 0.48) {
      const key = `${seg.index}:${kart.lap}`;
      if (kart.lastRingKey !== key) {
        kart.lastRingKey = key;
        kart.boostT = Math.max(kart.boostT, 1.15);
        kart.boostPower = Math.max(kart.boostPower, 1.24);
        spawnParticles(state, 'bubble', kart, 16, ['#7fe7dc', '#ffffff', '#ffd166']);
        if (kart.isPlayer) {
          events.push({ type: 'ring' });
          state.message = { text: 'TIDE RING +BOOST', until: state.time + 1.4 };
        }
      }
    }
    if (seg.boostPads) {
      for (const lane of seg.boostPads) {
        if (Math.abs(kart.x - lane) < 0.34 && kart.boostT < 0.4) {
          kart.boostT = 1.0;
          kart.boostPower = Math.max(kart.boostPower, 1.26);
          if (kart.isPlayer) events.push({ type: 'pad' });
        }
      }
    }
  }
}

// ------------------------------------------------------------------- player
function updatePlayer(state, input, dt, events) {
  const p = state.player;
  const seg = findSegment(state.track, p.z);
  const speedPercent = clamp(p.speed / MAX_SPEED, 0, 1.6);
  p.offroad = Math.abs(p.x) > 1.02;

  // steering, with the road's curve pushing the kart wide
  const steerRate = dt * (1.15 + 1.5 * Math.min(1, speedPercent));
  if (p.spinT <= 0) {
    if (input.left) p.x -= steerRate * (p.drifting && p.driftDir < 0 ? 1.25 : 1);
    if (input.right) p.x += steerRate * (p.drifting && p.driftDir > 0 ? 1.25 : 1);
  }
  p.x -= steerRate * speedPercent * seg.curve * 0.16;
  p.x = clamp(p.x, -2.6, 2.6);
  p.steerVis += (((input.left ? -1 : 0) + (input.right ? 1 : 0)) - p.steerVis) * Math.min(1, dt * 9);

  // drift: hold drift while steering to charge tiered boost sparks
  const steer = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const canDrift = input.drift && steer !== 0 && p.speed > MAX_SPEED * 0.42 && !p.offroad && p.spinT <= 0;
  if (canDrift) {
    if (!p.drifting) { p.drifting = true; p.driftDir = steer; p.driftCharge = 0; p.driftTier = 0; }
    p.driftCharge += dt * (steer === p.driftDir ? 1 : 0.35);
    const tier = DRIFT_TIERS.filter((t) => p.driftCharge >= t).length;
    if (tier > p.driftTier) { p.driftTier = tier; events.push({ type: 'driftTier', tier }); }
    p.x += p.driftDir * dt * 0.55;
    if (state.rng() < 0.85) {
      const colors = [['#caf0f8'], ['#48cae4', '#ffffff'], ['#ffb703', '#fb8500'], ['#f72585', '#ffd60a', '#7fe7dc']][p.driftTier];
      spawnParticles(state, 'spark', p, 2, colors);
    }
  } else if (p.drifting) {
    p.drifting = false;
    if (p.driftTier > 0 && p.spinT <= 0) {
      p.boostT = Math.max(p.boostT, [0, 0.9, 1.5, 2.2][p.driftTier]);
      p.boostPower = Math.max(p.boostPower, [1, 1.22, 1.33, 1.45][p.driftTier]);
      events.push({ type: 'driftBoost', tier: p.driftTier });
      spawnParticles(state, 'flame', p, 16, ['#ffb703', '#fb8500', '#ffffff']);
    }
    p.driftCharge = 0; p.driftTier = 0;
  }

  // throttle, brake, boost and offroad drag
  const topSpeed = MAX_SPEED * (p.boostT > 0 ? p.boostPower : 1) * (p.slowT > 0 ? 0.48 : 1);
  if (p.spinT > 0) {
    p.speed = Math.max(0, p.speed - MAX_SPEED * 1.4 * dt);
  } else if (input.up) {
    p.speed += ACCEL * (p.boostT > 0 ? 1.7 : 1) * dt;
  } else if (input.down) {
    p.speed -= BRAKE * dt;
  } else {
    p.speed -= MAX_SPEED * 0.16 * dt;
  }
  if (p.offroad && p.boostT <= 0 && p.speed > OFFROAD_LIMIT) {
    p.speed -= MAX_SPEED * 0.85 * dt;
    if (state.rng() < 0.5) spawnParticles(state, 'splash', p, 2, ['#e9d8a6', '#ffffff']);
  }
  p.speed = clamp(p.speed, -MAX_SPEED * 0.16, Math.max(topSpeed, p.speed - MAX_SPEED * 0.5 * dt));
  if (!input.up && p.boostT <= 0) p.speed = Math.min(p.speed, MAX_SPEED);

  // slipstream: sit in a rival's wake to charge a burst
  p.slipstream = false;
  if (p.speed > MAX_SPEED * 0.55 && p.boostT <= 0) {
    for (const other of state.karts) {
      if (other === p) continue;
      const gap = other.progress - p.progress;
      if (gap > 700 && gap < 2900 && Math.abs(other.x - p.x) < 0.36) {
        p.slipstream = true;
        p.slipT += dt;
        if (p.slipT > 1.15) {
          p.slipT = 0;
          p.boostT = 1.1; p.boostPower = Math.max(p.boostPower, 1.24);
          events.push({ type: 'slipstream' });
          state.message = { text: 'SLIPSTREAM BURST!', until: state.time + 1.4 };
        }
        break;
      }
    }
  }
  if (!p.slipstream) p.slipT = Math.max(0, p.slipT - dt * 1.6);

  if (input.itemPressed) useItem(state, p, events);
}

// -------------------------------------------------------------------- rivals
function updateRival(state, kart, dt, events) {
  const { difficulty } = state;
  const curve = upcomingCurve(state.track, kart.z, 16);
  const cornerFactor = 1 - Math.min(0.34, Math.abs(curve) * 0.052) * (1.15 - kart.skill);
  const gapToPlayer = state.player.progress - kart.progress;
  const rubber = 1 + clamp(gapToPlayer / 70000, -1, 1) * 0.055 * difficulty.rubber;
  let target = MAX_SPEED * kart.skill * difficulty.aiSpeed * cornerFactor * rubber;
  if (kart.boostT > 0) target = MAX_SPEED * kart.boostPower;
  if (kart.slowT > 0) target *= 0.48;
  if (kart.spinT > 0) target = 0;
  if (kart.finished) target = MAX_SPEED * 0.45;
  const rate = kart.speed < target ? ACCEL * 0.92 : MAX_SPEED * 0.9;
  kart.speed += clamp(target - kart.speed, -rate * dt, rate * dt);

  // lane choice: wander, dodge traps, occasionally hunt the item row
  kart.laneTimer -= dt;
  if (kart.laneTimer <= 0) {
    kart.laneTimer = 1.4 + state.rng() * 2.6;
    kart.targetX = (state.rng() * 2 - 1) * 0.72;
    const segAhead = findSegment(state.track, kart.z + SEGMENT_LENGTH * 22);
    if (segAhead.itemBoxes && !kart.item && state.rng() < 0.55) {
      kart.targetX = segAhead.itemBoxes[Math.floor(state.rng() * 3)].lane;
    }
  }
  for (const trap of state.traps) {
    const gap = trap.progress - kart.progress;
    if (gap > 0 && gap < 5200 && Math.abs(trap.x - kart.x) < 0.5 && state.rng() < 0.9) {
      kart.targetX = trap.x > 0 ? trap.x - 0.85 : trap.x + 0.85;
    }
  }
  // don't rear-end the kart in front: change lane or lift off
  for (const other of state.karts) {
    if (other === kart) continue;
    const gap = other.progress - kart.progress;
    if (gap > 0 && gap < 1500 && Math.abs(other.x - kart.x) < KART_WIDTH) {
      kart.targetX = clamp(kart.x + (kart.x <= other.x ? -0.7 : 0.7), -0.85, 0.85);
      if (gap < 800) kart.speed = Math.min(kart.speed, other.speed * 1.02);
    }
  }
  const driftVis = Math.abs(curve) > 3.2 && kart.speed > MAX_SPEED * 0.55;
  kart.drifting = driftVis && kart.spinT <= 0;
  kart.driftDir = curve > 0 ? 1 : -1;
  kart.driftTier = driftVis ? 2 : 0;
  const laneRate = dt * (0.55 + kart.aggression * 0.5);
  kart.x += clamp(kart.targetX - kart.x, -laneRate, laneRate);
  kart.x = clamp(kart.x, -0.92, 0.92);
  kart.steerVis = clamp((kart.targetX - kart.x) * 2, -1, 1);
  kart.offroad = false;

  if (kart.item && state.phase === 'racing') {
    kart.itemTimer -= dt * difficulty.aiItems;
    if (kart.itemTimer <= 0) useItem(state, kart, events);
  }
}

// ------------------------------------------------------------- shared motion
function advanceKart(state, kart, dt, events) {
  const travelled = kart.speed * dt;
  kart.dist += travelled;
  kart.progress += travelled;
  kart.z = wrapDistance(kart.z, travelled, state.track.length);
  if (travelled > 0) checkFurniture(state, kart, travelled, events);

  const laps = state.track.def.laps;
  const newLap = clamp(Math.floor(kart.progress / state.track.length) + 1, 1, laps);
  if (newLap > kart.lap && !kart.finished) {
    kart.lastLapTime = state.time - kart.lapStart;
    kart.lapStart = state.time;
    if (!kart.bestLapTime || kart.lastLapTime < kart.bestLapTime) kart.bestLapTime = kart.lastLapTime;
    kart.lap = newLap;
    if (kart.isPlayer) {
      if (newLap === laps) { setBanner(state, 'FINAL LAP!', 'Bring it home', 2.2); events.push({ type: 'finalLap' }); }
      else { setBanner(state, `LAP ${newLap}`, '', 1.8); events.push({ type: 'lap' }); }
    }
  }
  if (!kart.finished && kart.progress >= laps * state.track.length) {
    kart.finished = true;
    kart.finishTime = state.time;
    events.push({ type: 'kartFinished', kart });
    if (kart.isPlayer) finishRace(state, events);
  }
}

function finishRace(state, events) {
  state.phase = 'finished';
  const laps = state.track.def.laps;
  const total = laps * state.track.length;
  state.results = [...state.karts]
    .map((kart) => ({
      kart,
      time: kart.finished
        ? kart.finishTime
        : state.time + Math.max(0, total - kart.progress) / Math.max(MAX_SPEED * 0.72, kart.speed),
      estimated: !kart.finished,
    }))
    .sort((a, b) => a.time - b.time)
    .map((row, i) => ({ ...row, place: i + 1 }));
  const playerPlace = state.results.find((r) => r.kart.isPlayer).place;
  state.player.place = playerPlace;
  spawnParticles(state, 'confetti', state.player, 90,
    ['#ffcf3f', '#ef476f', '#7fe7dc', '#ffffff', '#c77dff']);
  events.push({ type: 'finish', place: playerPlace });
}

function updatePlaces(state) {
  const sorted = [...state.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  sorted.forEach((kart, i) => { kart.place = i + 1; });
  state.standings = sorted;
}

function updateProjectilesAndTraps(state, dt, events) {
  for (const shot of state.projectiles) {
    const step = shot.speed * dt;
    shot.progress += step;
    shot.travelled += step;
    for (const kart of state.karts) {
      if (kart.id === shot.owner || kart.finished) continue;
      if (Math.abs(kart.progress - shot.progress) < 620 && Math.abs(kart.x - shot.x) < 0.52) {
        shot.travelled = Infinity;
        if (kart.isPlayer && kart.shieldT <= 0 && kart.invulnT <= 0) state.inkT = 1.6;
        applyHit(state, kart, 'ink', events);
        break;
      }
    }
  }
  state.projectiles = state.projectiles.filter((s) => s.travelled < 34000);

  for (const trap of state.traps) {
    trap.ttl -= dt;
    trap.armT -= dt;
    for (const kart of state.karts) {
      if (kart.finished) continue;
      if (kart.id === trap.owner && trap.armT > 0) continue;
      if (Math.abs(kart.progress - trap.progress) < 520 && Math.abs(kart.x - trap.x) < 0.44) {
        trap.ttl = 0;
        applyHit(state, kart, 'crab', events);
        break;
      }
    }
  }
  state.traps = state.traps.filter((t) => t.ttl > 0);
}

function updateTimers(state, kart, dt, events) {
  kart.shieldT = Math.max(0, kart.shieldT - dt);
  kart.spinT = Math.max(0, kart.spinT - dt);
  kart.slowT = Math.max(0, kart.slowT - dt);
  kart.invulnT = Math.max(0, kart.invulnT - dt);
  kart.zapT = Math.max(0, kart.zapT - dt);
  kart.bumpCooldown = Math.max(0, kart.bumpCooldown - dt);
  if (kart.boostT > 0) {
    kart.boostT -= dt;
    if (kart.boostT <= 0) kart.boostPower = 1;
    if (state.rng() < 0.7) spawnParticles(state, 'flame', kart, 1, ['#ffb703', '#fb8500', '#ffffff']);
  }
  if (kart.rouletteT > 0) {
    kart.rouletteT -= dt;
    if (kart.rouletteT <= 0) {
      kart.item = kart.rouletteItem;
      kart.rouletteItem = null;
      events.push({ type: 'itemReady', item: kart.item });
    }
  }
}

// Kart-on-kart bumps: the player shoves and gets shoved, rivals jostle.
function updateBumps(state, events) {
  const p = state.player;
  for (const other of state.karts) {
    if (other === p) continue;
    const gap = other.progress - p.progress;
    if (Math.abs(gap) < 780 && overlap(p.x, KART_WIDTH, other.x, KART_WIDTH, 1.15)) {
      const push = p.x <= other.x ? -1 : 1;
      p.x = clamp(p.x + push * 0.045, -2.4, 2.4);
      other.x = clamp(other.x - push * 0.03, -0.95, 0.95);
      if (gap > 0 && p.speed > other.speed) p.speed = other.speed * 0.94;
      if (p.bumpCooldown <= 0) {
        p.bumpCooldown = 0.45;
        state.shake = Math.max(state.shake, 0.3);
        events.push({ type: 'bump', kart: other });
        spawnParticles(state, 'splash', p, 6, ['#ffffff', '#90e0ef']);
      }
    }
  }
}

// -------------------------------------------------------------------- update
export function updateRace(state, input, dt) {
  const events = [];
  dt = Math.min(dt, 1 / 30);
  updateParticles(state, dt);
  state.shake = Math.max(0, state.shake - dt * 1.8);
  state.inkT = Math.max(0, state.inkT - dt);
  if (state.banner && state.time > state.banner.until) state.banner = null;
  if (state.message && state.time > state.message.until) state.message = null;

  if (state.phase === 'countdown') {
    const before = Math.ceil(state.countdownT);
    state.countdownT -= dt;
    const after = Math.ceil(state.countdownT);
    if (after !== before && after > 0) events.push({ type: 'count', n: after });
    if (input.up) state.revHeldT += dt; else state.revHeldT = 0;
    // rivals rev and creep on the grid
    for (const kart of state.karts) kart.steerVis = Math.sin(state.time * 22 + kart.id) * 0.05;
    state.time += dt;
    if (state.countdownT <= 0) {
      state.phase = 'racing';
      state.time = 0;
      for (const kart of state.karts) kart.lapStart = 0;
      // rocket start: throttle tapped in the final beat, not held throughout
      if (input.up && state.revHeldT < 1.1) {
        state.player.boostT = 1.5;
        state.player.boostPower = 1.3;
        state.rocketStart = true;
        setBanner(state, 'ROCKET START!', '', 1.6);
      } else if (input.up && state.revHeldT >= 1.1) {
        state.player.slowT = 0.9;
        setBanner(state, 'WHEELSPIN!', 'Ease off the throttle', 1.6);
      } else {
        setBanner(state, 'GO!', '', 1.1);
      }
      events.push({ type: 'go' });
    }
    updatePlaces(state);
    return events;
  }

  state.time += dt;
  if (state.phase === 'racing' || state.phase === 'finished') {
    if (!state.player.finished) updatePlayer(state, input, dt, events);
    else { // victory cruise: autopilot the player kart home
      state.player.speed += clamp(MAX_SPEED * 0.5 - state.player.speed, -ACCEL * dt, ACCEL * dt);
      state.player.x += clamp(0 - state.player.x, -dt, dt);
    }
    for (const kart of state.karts) {
      if (!kart.isPlayer) updateRival(state, kart, dt, events);
    }
    for (const kart of state.karts) {
      updateTimers(state, kart, dt, events);
      advanceKart(state, kart, dt, events);
    }
    updateBumps(state, events);
    updateProjectilesAndTraps(state, dt, events);
    updatePlaces(state);
    // item crates respawn
    for (const seg of state.track.segments) {
      if (seg.itemBoxes) {
        for (const box of seg.itemBoxes) {
          if (box.taken && state.time >= box.respawnAt) box.taken = false;
        }
      }
    }
  }
  return events;
}

// Standings snapshot for the HUD ticker and results screen.
export function standingsRows(state) {
  return (state.standings || state.karts).map((kart) => ({
    place: kart.place, name: kart.name, paint: kart.paint,
    isPlayer: kart.isPlayer, lap: kart.lap, finished: kart.finished,
  }));
}
