// main.js — Glass Reef GP boot and screen state machine.
// Title (over a self-driving attract race) -> circuit select -> countdown ->
// race -> results, with pause and help overlays. Keyboard and mouse both
// drive every screen; ?shot=cover|grid|final|finish freezes a composed
// moment of the real simulation for screenshots.

import { TRACKS, DIFFICULTIES, PLAYER_PAINTS, MAX_SPEED, clamp } from './config.js';
import { buildTrack, findSegment } from './track.js';
import { createRace, updateRace, useItem } from './race.js';
import { renderScene } from './render.js';
import {
  drawRaceHud, drawCountdown, drawTitleScreen, drawHelpOverlay,
  drawSelectScreen, drawPauseOverlay, drawResultsOverlay,
} from './hud.js';
import { Input } from './input.js';
import { ReefAudio } from './audio.js';
import { setupShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const input = new Input(canvas);
const audio = new ReefAudio();

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const shotSeed = Number(params.get('seed') || 1);

const view = {
  clock: 0,
  skyOffset: 0,
  hoverId: null,
  muted: false,
  trackIndex: clamp(Number(params.get('track') || 0), 0, TRACKS.length - 1),
  difficultyIndex: 1,
  paintIndex: 0,
};

let screen = 'title';        // title | help | select | race | pause
let race = null;
let buttons = [];
let raceSeed = 100;
let pendingItemUse = false;

function newRace(seed) {
  const track = buildTrack(TRACKS[view.trackIndex], seed);
  return createRace({
    track,
    difficulty: DIFFICULTIES[view.difficultyIndex],
    playerPaint: PLAYER_PAINTS[view.paintIndex],
    seed,
  });
}

function startRace() {
  raceSeed += 17;
  race = newRace(raceSeed);
  view.skyOffset = 0;
  screen = 'race';
}

// Attract mode behind the menus: the player kart drives itself so the title
// sits over a living race, not a still picture.
function attractInput(state) {
  const seg = findSegment(state.track, state.player.z);
  const targetX = clamp(-seg.curve * 0.09, -0.55, 0.55);
  return {
    up: state.phase !== 'countdown',
    down: false,
    left: state.player.x > targetX + 0.08,
    right: state.player.x < targetX - 0.08,
    drift: Math.abs(seg.curve) > 3.6,
    itemPressed: Boolean(state.player.item),
  };
}

function handleButton(id) {
  audio.ensureStarted();
  if (id === 'to-select') screen = 'select';
  else if (id === 'to-help') screen = 'help';
  else if (id === 'close-help') screen = 'title';
  else if (id === 'back-title') screen = 'title';
  else if (id === 'toggle-sound') {
    view.muted = !view.muted;
    audio.setMuted(view.muted);
  } else if (id.startsWith('track-')) view.trackIndex = Number(id.slice(6));
  else if (id.startsWith('diff-')) view.difficultyIndex = Number(id.slice(5));
  else if (id.startsWith('paint-')) view.paintIndex = Number(id.slice(6));
  else if (id === 'start-race' || id === 'rematch' || id === 'restart') startRace();
  else if (id === 'resume') screen = 'race';
  else if (id === 'quit-select') { screen = 'select'; race = newRace(raceSeed); }
}

function handleKeys() {
  if (input.wasPressed('KeyM')) {
    view.muted = !view.muted;
    audio.setMuted(view.muted);
  }
  if (screen === 'title' && (input.wasPressed('Enter') || input.wasPressed('Space'))) screen = 'select';
  else if (screen === 'help' && (input.wasPressed('Escape') || input.wasPressed('Enter'))) screen = 'title';
  else if (screen === 'select') {
    if (input.wasPressed('ArrowLeft') || input.wasPressed('KeyA')) {
      view.trackIndex = (view.trackIndex + TRACKS.length - 1) % TRACKS.length;
    }
    if (input.wasPressed('ArrowRight') || input.wasPressed('KeyD')) {
      view.trackIndex = (view.trackIndex + 1) % TRACKS.length;
    }
    if (input.wasPressed('Enter')) startRace();
    if (input.wasPressed('Escape')) screen = 'title';
  } else if (screen === 'race') {
    if (input.wasPressed('Escape') || input.wasPressed('KeyP')) screen = 'pause';
    if (input.wasPressed('KeyR')) startRace();
  } else if (screen === 'pause') {
    if (input.wasPressed('Escape') || input.wasPressed('KeyP') || input.wasPressed('Enter')) screen = 'race';
    if (input.wasPressed('KeyR')) startRace();
  }
}

let lastTimestamp = performance.now();

function frame(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 1 / 20);
  lastTimestamp = timestamp;
  view.clock += dt;

  handleKeys();
  const clicked = input.takeClickedButton(buttons);
  if (clicked) handleButton(clicked.id);
  else if (screen === 'race' && input.mouse.down && !clicked) {
    // clicking the item slot fires the item; elsewhere the mouse steers
    const { x, y } = input.mouse;
    if (x >= 22 && x <= 126 && y >= canvas.height - 128 && y <= canvas.height - 24) {
      pendingItemUse = true;
      input.mouse.down = false;
    }
  }
  const hovered = input.hoveredButton(buttons);
  view.hoverId = hovered ? hovered.id : null;

  const inMenus = screen === 'title' || screen === 'help' || screen === 'select';
  if (inMenus) {
    if (!race || race.phase === 'finished') race = newRace(raceSeed);
    updateRace(race, attractInput(race), dt);
  } else if (screen === 'race') {
    const step = input.read(640);
    if (pendingItemUse) { step.itemPressed = true; pendingItemUse = false; }
    const events = updateRace(race, step, dt);
    for (const event of events) audio.playEvent(event);
  }

  // parallax: the dome and reef slide as the road bends
  const playerSeg = findSegment(race.track, race.player.z);
  const speedPercent = clamp(race.player.speed / MAX_SPEED, 0, 1.5);
  if (screen !== 'pause') view.skyOffset += playerSeg.curve * speedPercent * dt * 1.15;
  audio.update(speedPercent, screen === 'race' && race.phase === 'racing', dt);

  renderScene(ctx, race, view);
  buttons = [];
  if (screen === 'title') buttons = drawTitleScreen(ctx, view);
  else if (screen === 'help') buttons = drawHelpOverlay(ctx, view);
  else if (screen === 'select') buttons = drawSelectScreen(ctx, view);
  else {
    drawRaceHud(ctx, race, view);
    if (race.phase === 'countdown') drawCountdown(ctx, race, view.clock);
    if (race.phase === 'finished') buttons = drawResultsOverlay(ctx, race, view);
    if (screen === 'pause') buttons = drawPauseOverlay(ctx, view);
  }

  input.endFrame();
  requestAnimationFrame(frame);
}

// ------------------------------------------------------------ screenshot mode
if (shotName) {
  race = newRace(shotSeed);
  setupShot(race, shotName);
  view.clock = 12.34;
  view.skyOffset = 1.7;
  screen = 'race';
  const drawShot = () => {
    renderScene(ctx, race, view);
    drawRaceHud(ctx, race, view);
    if (race.phase === 'countdown') drawCountdown(ctx, race, view.clock);
    if (race.phase === 'finished') drawResultsOverlay(ctx, race, view);
    requestAnimationFrame(drawShot);
  };
  requestAnimationFrame(drawShot);
} else {
  race = newRace(raceSeed);
  requestAnimationFrame(frame);
}

// First gesture anywhere unlocks WebAudio.
window.addEventListener('pointerdown', () => audio.ensureStarted(), { once: true });
window.addEventListener('keydown', () => audio.ensureStarted(), { once: true });
