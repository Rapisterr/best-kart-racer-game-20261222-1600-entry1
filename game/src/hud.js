// hud.js — Glass Reef GP interface: race HUD, minimap, standings, menus.
// Every screen is drawn on the game canvas and returns its clickable buttons,
// so keyboard and mouse drive the same state machine in main.js.

import {
  VIEW, ITEMS, ITEM_IDS, TRACKS, DIFFICULTIES, PLAYER_PAINTS,
  MAX_SPEED, clamp, formatRaceTime, ordinal,
} from './config.js';
import { drawKart } from './render.js';
import { standingsRows } from './race.js';

const W = VIEW.width;
const H = VIEW.height;
const FONT = '"Trebuchet MS", "Segoe UI", sans-serif';

function panel(ctx, x, y, w, h, radius = 14, fill = 'rgba(4,34,46,0.78)') {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(127,231,220,0.45)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function text(ctx, str, x, y, size, color = '#eaf6f6', align = 'left', weight = 800) {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function shadowText(ctx, str, x, y, size, color, align = 'center') {
  ctx.font = `900 ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(2,20,28,0.85)';
  ctx.fillText(str, x + 3, y + 4);
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

export function drawButton(ctx, buttons, id, x, y, w, h, label, opts = {}) {
  const hover = opts.hoverId === id;
  const grad = ctx.createLinearGradient(0, y, 0, y + h);
  if (opts.primary) {
    grad.addColorStop(0, hover ? '#ffe066' : '#ffd166');
    grad.addColorStop(1, hover ? '#ffb703' : '#fb8500');
  } else {
    grad.addColorStop(0, hover ? 'rgba(23,90,110,0.95)' : 'rgba(10,66,88,0.9)');
    grad.addColorStop(1, hover ? 'rgba(14,70,88,0.95)' : 'rgba(6,47,66,0.9)');
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x + 12, y);
  ctx.arcTo(x + w, y, x + w, y + h, 12);
  ctx.arcTo(x + w, y + h, x, y + h, 12);
  ctx.arcTo(x, y + h, x, y, 12);
  ctx.arcTo(x, y, x + w, y, 12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = opts.primary ? '#fff3b0' : 'rgba(127,231,220,0.7)';
  ctx.lineWidth = hover ? 3 : 1.8;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + h / 2 + 1, opts.size || 21,
    opts.primary ? '#5e3a06' : '#eaf6f6', 'center', 900);
  buttons.push({ id, x, y, w, h });
  return buttons;
}

// ------------------------------------------------------------------ minimap
function drawMinimap(ctx, state, x, y, w, h) {
  panel(ctx, x, y, w, h, 12, 'rgba(4,34,46,0.66)');
  const outline = state.track.minimap;
  const px = (p) => x + 12 + p.x * (w - 24);
  const py = (p) => y + 12 + p.y * (h - 24);
  ctx.strokeStyle = 'rgba(234,246,246,0.85)';
  ctx.lineWidth = 5;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  outline.forEach((p, i) => (i ? ctx.lineTo(px(p), py(p)) : ctx.moveTo(px(p), py(p))));
  ctx.closePath(); ctx.stroke();
  ctx.strokeStyle = 'rgba(10,66,88,0.9)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  // start line tick
  const s0 = outline[2];
  ctx.fillStyle = '#ffd166';
  ctx.fillRect(px(s0) - 3, py(s0) - 3, 6, 6);
  const total = state.track.length;
  for (const kart of state.karts) {
    const frac = (((kart.progress % total) + total) % total) / total;
    const idx = Math.floor(frac * outline.length) % outline.length;
    const p = outline[idx];
    ctx.fillStyle = kart.paint;
    ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(2,20,28,0.8)';
    ctx.lineWidth = kart.isPlayer ? 2.4 : 1.2;
    ctx.beginPath();
    ctx.arc(px(p), py(p), kart.isPlayer ? 6 : 4.2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
}

// ----------------------------------------------------------------- item slot
function drawItemSlot(ctx, state, clock) {
  const p = state.player;
  const x = 22; const y = H - 128; const size = 104;
  panel(ctx, x, y, size, size, 16, 'rgba(4,34,46,0.82)');
  text(ctx, 'ITEM  [E]', x + size / 2, y + 15, 13, '#9adbe8', 'center', 900);
  let item = null;
  let spinning = false;
  if (p.rouletteT > 0) {
    spinning = true;
    item = ITEMS[ITEM_IDS[Math.floor(clock * 14) % ITEM_IDS.length]];
  } else if (p.item) {
    item = ITEMS[p.item];
  }
  if (item) {
    const bob = spinning ? Math.sin(clock * 18) * 3 : Math.sin(clock * 3) * 2;
    const glow = ctx.createRadialGradient(x + size / 2, y + 52 + bob, 4, x + size / 2, y + 52 + bob, 44);
    glow.addColorStop(0, item.color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x + size / 2, y + 52 + bob, 44, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    shadowText(ctx, item.icon, x + size / 2, y + 50 + bob, 52, item.color);
    text(ctx, spinning ? '···' : item.name, x + size / 2, y + size - 14, 14.5, '#ffe9a8', 'center', 900);
  } else {
    text(ctx, '—', x + size / 2, y + 52, 34, 'rgba(234,246,246,0.35)', 'center', 900);
    text(ctx, 'grab a crate', x + size / 2, y + size - 14, 13, 'rgba(154,219,232,0.8)', 'center', 700);
  }
  // drift charge bar under the slot
  if (p.drifting || p.driftTier > 0) {
    const tiers = ['#caf0f8', '#48cae4', '#ffb703', '#f72585'];
    panel(ctx, x, y - 34, size, 24, 8, 'rgba(4,34,46,0.8)');
    text(ctx, 'DRIFT', x + 8, y - 21, 12, '#9adbe8', 'left', 900);
    const frac = clamp(p.driftCharge / 2.3, 0, 1);
    ctx.fillStyle = tiers[p.driftTier];
    ctx.fillRect(x + 52, y - 27, (size - 60) * frac, 12);
  }
  if (p.slipstream) {
    text(ctx, 'SLIPSTREAM…', x + size / 2, y - 48, 15, '#7fe7dc', 'center', 900);
  }
}

// -------------------------------------------------------------------- HUD
export function drawRaceHud(ctx, state, view) {
  const p = state.player;
  const clock = view.clock;

  // position + standings, top left
  panel(ctx, 18, 16, 196, 58, 14);
  shadowText(ctx, ordinal(p.place), 66, 46, 42, p.place === 1 ? '#ffd60a' : '#ffffff');
  text(ctx, `/ ${state.karts.length}`, 118, 52, 20, '#9adbe8', 'left', 900);
  text(ctx, state.track.def.name, 200, 34, 14, 'rgba(234,246,246,0.0)', 'left');
  const rows = standingsRows(state);
  panel(ctx, 18, 82, 196, rows.length * 21 + 14, 12, 'rgba(4,34,46,0.62)');
  rows.forEach((row, i) => {
    const ry = 82 + 17 + i * 21;
    if (row.isPlayer) {
      ctx.fillStyle = 'rgba(255,209,102,0.22)';
      ctx.fillRect(24, ry - 10, 184, 20);
    }
    text(ctx, `${row.place}`, 34, ry, 14, '#9adbe8', 'center', 900);
    ctx.fillStyle = row.paint;
    ctx.beginPath(); ctx.arc(52, ry, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1; ctx.stroke();
    text(ctx, row.name, 66, ry, 13.5, row.isPlayer ? '#ffd166' : '#eaf6f6', 'left', row.isPlayer ? 900 : 700);
    text(ctx, row.finished ? 'FIN' : `L${row.lap}`, 202, ry, 12, '#9adbe8', 'right', 800);
  });

  // lap + times, top right
  panel(ctx, W - 252, 16, 234, 92, 14);
  text(ctx, 'LAP', W - 228, 40, 15, '#9adbe8', 'left', 900);
  shadowText(ctx, `${p.lap} / ${state.track.def.laps}`, W - 96, 42, 36, p.lap === state.track.def.laps ? '#ffd60a' : '#ffffff');
  text(ctx, 'TIME', W - 228, 76, 13, '#9adbe8', 'left', 900);
  text(ctx, formatRaceTime(state.time), W - 150, 76, 19, '#eaf6f6', 'left', 900);
  text(ctx, 'BEST', W - 228, 96, 13, '#9adbe8', 'left', 900);
  text(ctx, p.bestLapTime ? formatRaceTime(p.bestLapTime) : '--:--.--', W - 150, 96, 16, '#ffe9a8', 'left', 800);

  drawItemSlot(ctx, state, clock);
  drawMinimap(ctx, state, W - 196, H - 252, 178, 128);

  // speedometer, bottom right
  const kmh = Math.round(Math.abs(p.speed) / MAX_SPEED * 168);
  panel(ctx, W - 196, H - 112, 178, 88, 14);
  shadowText(ctx, String(kmh), W - 122, H - 76, 52, p.boostT > 0 ? '#ffd60a' : '#ffffff');
  text(ctx, 'km/h', W - 52, H - 58, 16, '#9adbe8', 'left', 900);
  const speedFrac = clamp(Math.abs(p.speed) / (MAX_SPEED * 1.5), 0, 1);
  ctx.fillStyle = 'rgba(234,246,246,0.18)';
  ctx.fillRect(W - 180, H - 40, 146, 9);
  const barGrad = ctx.createLinearGradient(W - 180, 0, W - 34, 0);
  barGrad.addColorStop(0, '#2ec4b6'); barGrad.addColorStop(0.7, '#ffd166'); barGrad.addColorStop(1, '#ef476f');
  ctx.fillStyle = barGrad;
  ctx.fillRect(W - 180, H - 40, 146 * speedFrac, 9);

  // centre banner + toast message
  if (state.banner) {
    const scaleIn = clamp(1 - (state.banner.until - state.time - 2.0), 0.6, 1);
    ctx.save();
    ctx.translate(W / 2, 104);
    ctx.scale(scaleIn, scaleIn);
    shadowText(ctx, state.banner.title, 0, 0, 56, '#ffd60a');
    if (state.banner.sub) text(ctx, state.banner.sub, 0, 42, 20, '#eaf6f6', 'center', 800);
    ctx.restore();
  }
  if (state.message) {
    panel(ctx, W / 2 - 150, H - 176, 300, 36, 18, 'rgba(4,34,46,0.78)');
    text(ctx, state.message.text, W / 2, H - 157, 19, '#7fe7dc', 'center', 900);
  }
  if (p.offroad && state.phase === 'racing') {
    text(ctx, 'OFF THE CAUSEWAY!', W / 2, H - 208, 17, '#ffb3ba', 'center', 900);
  }
  if (view.muted) text(ctx, 'MUTED [M]', W - 40, 128, 13, '#9adbe8', 'right', 800);
}

// -------------------------------------------------------------- countdown
export function drawCountdown(ctx, state, clock) {
  const t = state.countdownT;
  const lit = t > 2.6 ? 1 : t > 1.6 ? 2 : t > 0.6 ? 3 : 4;
  // compact light bar across the top so the start gantry stays readable
  panel(ctx, W / 2 - 196, 12, 392, 62, 16, 'rgba(4,34,46,0.88)');
  for (let i = 0; i < 4; i++) {
    const cx = W / 2 - 148 + i * 62;
    const on = i < lit;
    const color = i === 3 ? '#2ee66b' : '#ef476f';
    if (on) {
      const glow = ctx.createRadialGradient(cx, 43, 2, cx, 43, 34);
      glow.addColorStop(0, color); glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.save(); ctx.globalAlpha = 0.55; ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(cx, 43, 34, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = on ? color : 'rgba(234,246,246,0.16)';
    ctx.beginPath(); ctx.arc(cx, 43, 20, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.stroke();
  }
  const label = t > 0.6 ? String(Math.ceil(t - 0.6)) : 'GO!';
  shadowText(ctx, label, W / 2 + 132, 44, 44, t > 0.6 ? '#ffffff' : '#2ee66b');
  panel(ctx, W / 2 - 330, H - 44, 660, 34, 17, 'rgba(4,34,46,0.82)');
  text(ctx, 'Tap W / ↑ on GO for a rocket start — holding it spins the wheels',
    W / 2, H - 26, 16, '#ffe9a8', 'center', 800);
}

// -------------------------------------------------------------------- title
export function drawTitleScreen(ctx, view) {
  const buttons = [];
  ctx.fillStyle = 'rgba(2,20,28,0.34)';
  ctx.fillRect(0, 0, W, H);
  shadowText(ctx, 'GLASS REEF GP', W / 2, 92, 86, '#ffd60a');
  shadowText(ctx, 'kart racing under the sea-glass dome', W / 2, 148, 27, '#bdf3ec');
  text(ctx, '8 karts · 3 circuits · drift boosts · tide rings · 6 sea-creature items',
    W / 2, 186, 18, '#eaf6f6', 'center', 800);
  drawButton(ctx, buttons, 'to-select', W / 2 - 170, 222, 340, 62, '🏁  START RACING',
    { primary: true, hoverId: view.hoverId, size: 26 });
  drawButton(ctx, buttons, 'to-help', W / 2 - 170, 300, 164, 50, 'HOW TO PLAY', { hoverId: view.hoverId, size: 17 });
  drawButton(ctx, buttons, 'toggle-sound', W / 2 + 6, 300, 164, 50,
    view.muted ? 'SOUND: OFF' : 'SOUND: ON', { hoverId: view.hoverId, size: 17 });
  text(ctx, 'WASD / arrows drive · Space drift · E item · Esc pause · mouse steers with left button held',
    W / 2, 392, 16, 'rgba(234,246,246,0.92)', 'center', 700);
  text(ctx, 'Thread the glowing tide rings, drift the corners, and cross the line first.',
    W / 2, 420, 16, '#ffe9a8', 'center', 800);
  return buttons;
}

export function drawHelpOverlay(ctx, view) {
  const buttons = [];
  ctx.fillStyle = 'rgba(2,20,28,0.72)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 430, 42, 860, 396, 20, 'rgba(4,34,46,0.94)');
  shadowText(ctx, 'HOW TO PLAY', W / 2, 84, 40, '#ffd60a');
  const lines = [
    ['Drive', 'W A S D or arrow keys — or hold the left mouse button and steer with the mouse'],
    ['Drift', 'Hold Space (or Shift) while steering: sparks charge blue → gold → rainbow, release for boost'],
    ['Items', 'Drive through golden crates, then press E (or click the item slot) to use what you rolled'],
    ['Tide rings', 'Thread a glowing ring for an instant surge; chevron pads boost too'],
    ['Slipstream', 'Sit in a rival\'s wake until the burst fires, then swing past'],
    ['Race', '3 laps against 7 rivals. Leaders roll defence, the back of the field rolls comebacks'],
  ];
  lines.forEach(([head, body], i) => {
    const y = 132 + i * 38;
    text(ctx, head, W / 2 - 392, y, 18, '#7fe7dc', 'left', 900);
    text(ctx, body, W / 2 - 252, y, 16.5, '#eaf6f6', 'left', 600);
  });
  const itemLine = Object.values(ITEMS).map((i) => `${i.icon} ${i.name}`).join('    ');
  text(ctx, itemLine, W / 2, 372, 16, '#ffe9a8', 'center', 800);
  drawButton(ctx, buttons, 'close-help', W / 2 - 110, 392, 220, 38, 'BACK', { primary: true, hoverId: view.hoverId, size: 18 });
  return buttons;
}

// ------------------------------------------------------------------- select
export function drawSelectScreen(ctx, view) {
  const buttons = [];
  ctx.fillStyle = 'rgba(2,20,28,0.55)';
  ctx.fillRect(0, 0, W, H);
  shadowText(ctx, 'CHOOSE YOUR CIRCUIT', W / 2, 48, 44, '#ffd60a');

  TRACKS.forEach((track, i) => {
    const x = 64 + i * 392;
    const y = 92; const w = 360; const h = 196;
    const selected = view.trackIndex === i;
    panel(ctx, x, y, w, h, 18, selected ? 'rgba(10,66,88,0.95)' : 'rgba(4,34,46,0.82)');
    if (selected) {
      ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
      ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    }
    // palette preview strip: sky, water, road, arch
    const pal = track.palette;
    const grad = ctx.createLinearGradient(0, y + 14, 0, y + 104);
    grad.addColorStop(0, pal.skyTop); grad.addColorStop(0.6, pal.skyMid); grad.addColorStop(1, pal.skyLow);
    ctx.fillStyle = grad;
    ctx.fillRect(x + 14, y + 14, w - 28, 90);
    ctx.fillStyle = pal.water;
    ctx.fillRect(x + 14, y + 74, w - 28, 30);
    ctx.fillStyle = pal.road;
    ctx.beginPath();
    ctx.moveTo(x + w / 2 - 16, y + 74); ctx.lineTo(x + w / 2 + 16, y + 74);
    ctx.lineTo(x + w / 2 + 92, y + 104); ctx.lineTo(x + w / 2 - 92, y + 104);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = pal.rumbleA;
    ctx.fillRect(x + w / 2 - 96, y + 100, 192, 4);
    ctx.strokeStyle = pal.archTrim; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(x + w / 2, y + 78, 52, Math.PI, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = pal.sun;
    ctx.beginPath(); ctx.arc(x + w - 58, y + 38, 14, 0, Math.PI * 2); ctx.fill();
    text(ctx, track.cup, x + w / 2, y + 124, 14, '#9adbe8', 'center', 900);
    text(ctx, track.name, x + w / 2, y + 148, 23, '#ffffff', 'center', 900);
    text(ctx, track.blurb, x + w / 2, y + 176, 14.5, '#cfe8ec', 'center', 600);
    buttons.push({ id: `track-${i}`, x, y, w, h });
  });

  text(ctx, 'RIVALS', 92, 330, 16, '#9adbe8', 'left', 900);
  DIFFICULTIES.forEach((diff, i) => {
    const x = 92 + i * 252;
    const selected = view.difficultyIndex === i;
    drawButton(ctx, buttons, `diff-${i}`, x, 352, 236, 52,
      `${selected ? '● ' : ''}${diff.name}`, { primary: selected, hoverId: view.hoverId, size: 19 });
    text(ctx, diff.blurb, x + 118, 424, 14, '#cfe8ec', 'center', 600);
  });

  // paint swatches + kart preview
  text(ctx, 'YOUR KART', 884, 330, 16, '#9adbe8', 'left', 900);
  PLAYER_PAINTS.forEach((paint, i) => {
    const cx = 906 + i * 58;
    ctx.fillStyle = paint.paint;
    ctx.beginPath(); ctx.arc(cx, 378, 21, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = view.paintIndex === i ? '#ffd166' : 'rgba(255,255,255,0.55)';
    ctx.lineWidth = view.paintIndex === i ? 4 : 2;
    ctx.stroke();
    buttons.push({ id: `paint-${i}`, x: cx - 24, y: 352, w: 48, h: 52 });
  });
  const preview = PLAYER_PAINTS[view.paintIndex];
  drawKart(ctx, 1128, 452, 150, {
    id: 0, paint: preview.paint, trim: preview.trim, helmet: preview.helmet,
    suit: '#1d6fb8', speed: 0, steerVis: 0, drifting: false, driftDir: 0,
    boostT: 0, shieldT: 0, spinT: 0, zapT: 0,
  }, view.clock, {});
  text(ctx, preview.name, 906 + view.paintIndex * 58, 424, 14, '#ffe9a8', 'center', 800);

  drawButton(ctx, buttons, 'start-race', W / 2 - 190, 430, 380, 44, '🏁  TO THE GRID',
    { primary: true, hoverId: view.hoverId, size: 22 });
  drawButton(ctx, buttons, 'back-title', 64, 430, 150, 44, '← BACK', { hoverId: view.hoverId, size: 18 });
  return buttons;
}

// -------------------------------------------------------------------- pause
export function drawPauseOverlay(ctx, view) {
  const buttons = [];
  ctx.fillStyle = 'rgba(2,20,28,0.66)';
  ctx.fillRect(0, 0, W, H);
  panel(ctx, W / 2 - 240, 86, 480, 308, 20, 'rgba(4,34,46,0.94)');
  shadowText(ctx, 'PAUSED', W / 2, 136, 48, '#ffd60a');
  drawButton(ctx, buttons, 'resume', W / 2 - 160, 176, 320, 52, 'RESUME', { primary: true, hoverId: view.hoverId });
  drawButton(ctx, buttons, 'restart', W / 2 - 160, 240, 320, 52, 'RESTART RACE', { hoverId: view.hoverId });
  drawButton(ctx, buttons, 'quit-select', W / 2 - 160, 304, 320, 52, 'CHANGE CIRCUIT', { hoverId: view.hoverId });
  text(ctx, view.muted ? 'Sound off — M to unmute' : 'Sound on — M to mute', W / 2, 372, 15, '#9adbe8', 'center', 700);
  return buttons;
}

// ------------------------------------------------------------------ results
export function drawResultsOverlay(ctx, state, view) {
  const buttons = [];
  const results = state.results || [];
  const playerRow = results.find((r) => r.kart.isPlayer);
  const place = playerRow ? playerRow.place : state.player.place;
  const headline = place === 1 ? '🏆 YOU WIN THE REEF CUP RACE!'
    : place <= 3 ? `${ordinal(place)} — ON THE PODIUM!`
      : `${ordinal(place)} PLACE`;
  panel(ctx, W / 2 - 330, 34, 660, 352, 20, 'rgba(4,34,46,0.9)');
  shadowText(ctx, headline, W / 2, 76, place === 1 ? 40 : 44, place === 1 ? '#ffd60a' : '#ffffff');
  text(ctx, `${state.track.def.name} · ${state.difficulty.name} · your best lap ${state.player.bestLapTime ? formatRaceTime(state.player.bestLapTime) : '--:--.--'}`,
    W / 2, 110, 16, '#9adbe8', 'center', 800);
  results.forEach((row, i) => {
    const y = 142 + i * 29;
    if (row.kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,209,102,0.2)';
      ctx.fillRect(W / 2 - 306, y - 13, 612, 26);
    }
    text(ctx, ordinal(row.place), W / 2 - 272, y, 18, row.place === 1 ? '#ffd60a' : '#9adbe8', 'center', 900);
    ctx.fillStyle = row.kart.paint;
    ctx.beginPath(); ctx.arc(W / 2 - 222, y, 8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2; ctx.stroke();
    text(ctx, row.kart.name, W / 2 - 202, y, 18, row.kart.isPlayer ? '#ffd166' : '#eaf6f6', 'left', row.kart.isPlayer ? 900 : 700);
    text(ctx, `${formatRaceTime(row.time)}${row.estimated ? ' *' : ''}`, W / 2 + 282, y, 18, '#eaf6f6', 'right', 800);
  });
  text(ctx, '* projected from race pace', W / 2 + 282, 142 + results.length * 29 + 2, 12.5, 'rgba(154,219,232,0.85)', 'right', 600);
  drawButton(ctx, buttons, 'rematch', W / 2 - 330, 404, 300, 54, '↻  REMATCH',
    { primary: true, hoverId: view.hoverId, size: 22 });
  drawButton(ctx, buttons, 'quit-select', W / 2 + 30, 404, 300, 54, 'CHANGE CIRCUIT',
    { hoverId: view.hoverId, size: 22 });
  return buttons;
}
