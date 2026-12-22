// render.js — Glass Reef GP scene renderer (Canvas 2D, no assets).
// A segment-projected pseudo-3D causeway under a sea-glass dome: gradient
// water-sky, god rays, reef silhouettes, fish and bubbles above; stone road,
// sand shoulders, coral and lantern dressing, tide rings, item crates and
// eight vector-drawn karts below. Everything is drawn from code each frame.

import {
  VIEW, SEGMENT_LENGTH, ROAD_WIDTH, CAMERA_HEIGHT, CAMERA_DEPTH, PLAYER_Z,
  DRAW_DISTANCE, FOG_DENSITY, MAX_SPEED, clamp, makeRng,
} from './config.js';
import { findSegment } from './track.js';

const W = VIEW.width;
const H = VIEW.height;
const HORIZON = H / 2;

// ------------------------------------------------------------ small helpers
function polygon(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.lineTo(x4, y4);
  ctx.closePath(); ctx.fill();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function shade(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp(Math.round(((n >> 16) & 255) * factor), 0, 255);
  const g = clamp(Math.round(((n >> 8) & 255) * factor), 0, 255);
  const b = clamp(Math.round((n & 255) * factor), 0, 255);
  return `rgb(${r},${g},${b})`;
}

function project(p, worldY, worldZ, cameraX, cameraY, cameraZ) {
  const dz = worldZ - cameraZ;
  p.scale = CAMERA_DEPTH / Math.max(1, dz);
  // cameraX is measured from the road centre to the camera, so the road
  // shifts opposite the player's lateral position on screen
  p.x = Math.round(W / 2 - (p.scale * cameraX * W) / 2);
  p.y = Math.round(HORIZON - (p.scale * (worldY - cameraY) * H) / 2);
  p.w = Math.round((p.scale * ROAD_WIDTH * W) / 2);
  return dz;
}

// --------------------------------------------------------------------- sky
function drawSky(ctx, palette, clock, skyOffset) {
  const grad = ctx.createLinearGradient(0, 0, 0, HORIZON + 30);
  grad.addColorStop(0, palette.skyTop);
  grad.addColorStop(0.55, palette.skyMid);
  grad.addColorStop(1, palette.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // sun glow through the dome glass
  const sunX = W * 0.72 - skyOffset * 30;
  const glow = ctx.createRadialGradient(sunX, 52, 8, sunX, 52, 340);
  glow.addColorStop(0, 'rgba(255,243,176,0.95)');
  glow.addColorStop(0.25, 'rgba(255,230,150,0.35)');
  glow.addColorStop(1, 'rgba(255,230,150,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, HORIZON + 60);
  ctx.fillStyle = palette.sun;
  ctx.beginPath(); ctx.arc(sunX, 52, 30, 0, Math.PI * 2); ctx.fill();

  // god rays slanting down through the water
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const baseX = ((i * 210 + clock * 9 - skyOffset * 60) % (W + 320)) - 160;
    const sway = Math.sin(clock * 0.35 + i * 1.7) * 26;
    ctx.fillStyle = `rgba(190,242,255,${0.05 + 0.03 * Math.sin(clock * 0.6 + i)})`;
    ctx.beginPath();
    ctx.moveTo(baseX, -10);
    ctx.lineTo(baseX + 54, -10);
    ctx.lineTo(baseX + 150 + sway, HORIZON + 40);
    ctx.lineTo(baseX + 40 + sway, HORIZON + 40);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();

  // the great glass dome: concentric arcs with rivet seams
  ctx.strokeStyle = 'rgba(190,242,255,0.20)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(W / 2 - skyOffset * 18, HORIZON + 190, 520 + i * 190, 330 + i * 105, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(190,242,255,0.10)';
  ctx.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + i * 60 - skyOffset * 18, HORIZON - 285);
    ctx.quadraticCurveTo(W / 2 + i * 210 - skyOffset * 18, HORIZON - 120, W / 2 + i * 330 - skyOffset * 18, HORIZON + 6);
    ctx.stroke();
  }

  drawReefSilhouette(ctx, palette, skyOffset, 0.35, 46, 0.55);
  drawReefSilhouette(ctx, palette, skyOffset, 0.8, 78, 0.9);
  drawFishSchool(ctx, clock, skyOffset);
  drawBubbles(ctx, clock);
}

// Precomputed ridge lines so the reef skyline is stable frame to frame.
const RIDGES = [makeRng(41), makeRng(97)].map((rng) => {
  const pts = [];
  let y = 0.5;
  for (let i = 0; i <= 64; i++) {
    y = clamp(y + (rng() - 0.5) * 0.55, 0.08, 1);
    pts.push(y);
  }
  return pts;
});

function drawReefSilhouette(ctx, palette, skyOffset, parallax, height, alpha) {
  const ridge = RIDGES[parallax < 0.5 ? 0 : 1];
  const shift = ((skyOffset * parallax * 140) % W + W) % W;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = palette.silhouette;
  for (const startX of [-shift, W - shift]) {
    ctx.beginPath();
    ctx.moveTo(startX, HORIZON + 4);
    for (let i = 0; i < ridge.length; i++) {
      ctx.lineTo(startX + (i / (ridge.length - 1)) * W, HORIZON + 4 - ridge[i] * height);
    }
    ctx.lineTo(startX + W, HORIZON + 4);
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawFishSchool(ctx, clock, skyOffset) {
  ctx.fillStyle = 'rgba(6,40,60,0.55)';
  for (let i = 0; i < 16; i++) {
    const speed = 14 + (i % 5) * 5;
    const x = ((i * 173 + clock * speed - skyOffset * 90) % (W + 120)) - 60;
    const y = 44 + (i % 6) * 26 + Math.sin(clock * 1.6 + i * 2.1) * 7;
    const s = 5 + (i % 4) * 2.4;
    const wag = Math.sin(clock * 9 + i * 3) * 0.35;
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    ctx.ellipse(0, 0, s * 1.7, s * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-s * 1.5, 0);
    ctx.lineTo(-s * 2.5, -s * (0.8 + wag));
    ctx.lineTo(-s * 2.5, s * (0.8 - wag));
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
}

function drawBubbles(ctx, clock) {
  ctx.strokeStyle = 'rgba(220,250,255,0.5)';
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 34; i++) {
    const rise = (clock * (12 + (i % 7) * 4) + i * 67) % (HORIZON + 90);
    const x = (i * 211) % W + Math.sin(clock * 1.3 + i * 1.9) * 9;
    const y = HORIZON + 70 - rise;
    const r = 2 + (i % 5) * 1.7;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.3, 0, Math.PI * 2); ctx.fill();
  }
}

// ---------------------------------------------------------- roadside sprites
// Each sprite is drawn in a unit box (0..1 wide, 0..1 tall, origin bottom
// centre) and scaled by projection, so one drawing serves every distance.
const SPRITE_SIZE = {
  coral: { w: 1500, h: 0.95 }, kelp: { w: 950, h: 2.1 }, rock: { w: 1700, h: 0.8 },
  lantern: { w: 620, h: 2.5 }, shell: { w: 1100, h: 0.62 }, anemone: { w: 1050, h: 0.8 },
  stall: { w: 2100, h: 1.25 },
};

function drawRoadsideSprite(ctx, type, x, y, w, clock, seed) {
  const h = w * (SPRITE_SIZE[type]?.h || 1);
  ctx.save();
  ctx.translate(x, y);
  if (type === 'lantern') {
    ctx.fillStyle = '#123332';
    ctx.fillRect(-w * 0.045, -h, w * 0.09, h);
    ctx.fillRect(-w * 0.3, -h, w * 0.6, w * 0.07);
    const flicker = 0.85 + Math.sin(clock * 7 + seed * 9) * 0.15;
    const glow = ctx.createRadialGradient(0, -h + w * 0.34, 2, 0, -h + w * 0.34, w * 0.85);
    glow.addColorStop(0, `rgba(255,209,102,${0.75 * flicker})`);
    glow.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, -h + w * 0.34, w * 0.85, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd166';
    roundRect(ctx, -w * 0.17, -h + w * 0.12, w * 0.34, w * 0.44, w * 0.1); ctx.fill();
    ctx.strokeStyle = '#7f4f24'; ctx.lineWidth = Math.max(1, w * 0.03); ctx.stroke();
    ctx.fillStyle = '#fff3b0';
    ctx.beginPath(); ctx.arc(0, -h + w * 0.34, w * 0.09, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'coral') {
    const colors = ['#ff6b9d', '#ff8c42', '#c77dff'];
    for (let i = 0; i < 6; i++) {
      const bx = (i / 5 - 0.5) * w * 0.8;
      const bh = h * (0.45 + ((seed * (i + 3)) % 10) / 16);
      ctx.strokeStyle = colors[i % 3];
      ctx.lineWidth = w * 0.09;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.quadraticCurveTo(bx + Math.sin(seed + i) * w * 0.14, -bh * 0.6, bx + Math.cos(seed * 2 + i) * w * 0.2, -bh);
      ctx.stroke();
      ctx.fillStyle = '#ffe5ec';
      ctx.beginPath(); ctx.arc(bx + Math.cos(seed * 2 + i) * w * 0.2, -bh, w * 0.055, 0, Math.PI * 2); ctx.fill();
    }
  } else if (type === 'kelp') {
    for (let i = 0; i < 5; i++) {
      const bx = (i / 4 - 0.5) * w * 0.75;
      const sway = Math.sin(clock * 1.1 + seed * 5 + i * 1.3) * w * 0.16;
      ctx.strokeStyle = i % 2 ? '#2d9d5f' : '#1f7a45';
      ctx.lineWidth = w * 0.11;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bx, 0);
      ctx.bezierCurveTo(bx - sway, -h * 0.35, bx + sway, -h * 0.7, bx + sway * 1.4, -h);
      ctx.stroke();
      ctx.fillStyle = 'rgba(120,220,150,0.8)';
      for (let j = 1; j <= 3; j++) {
        ctx.beginPath();
        ctx.ellipse(bx + sway * j * 0.4 + (j % 2 ? w * 0.12 : -w * 0.12), -h * j * 0.26, w * 0.13, w * 0.05, j, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (type === 'rock') {
    ctx.fillStyle = '#4a5d68';
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, 0); ctx.lineTo(-w * 0.34, -h * 0.72); ctx.lineTo(-w * 0.05, -h);
    ctx.lineTo(w * 0.3, -h * 0.82); ctx.lineTo(w * 0.5, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#647d8a';
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.72); ctx.lineTo(-w * 0.05, -h); ctx.lineTo(w * 0.08, -h * 0.3);
    ctx.lineTo(-w * 0.18, -h * 0.18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(127,231,220,0.5)';
    ctx.beginPath(); ctx.ellipse(w * 0.16, -h * 0.55, w * 0.1, w * 0.045, 0.4, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'shell') {
    ctx.fillStyle = '#ffc8dd';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - (i / 8) * Math.PI;
      const r = w * 0.5 * (0.82 + (i % 2) * 0.18);
      ctx.lineTo(Math.cos(a) * r, -Math.sin(a) * h);
    }
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#e07a9b'; ctx.lineWidth = Math.max(1, w * 0.025);
    for (let i = 1; i < 8; i++) {
      const a = Math.PI - (i / 8) * Math.PI;
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * w * 0.48, -Math.sin(a) * h * 0.96); ctx.stroke();
    }
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(0, -h * 0.16, w * 0.09, 0, Math.PI * 2); ctx.fill();
  } else if (type === 'anemone') {
    ctx.fillStyle = '#7b2cbf';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.18, w * 0.42, h * 0.3, 0, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const sway = Math.sin(clock * 2.2 + seed * 7 + i) * w * 0.05;
      ctx.strokeStyle = i % 2 ? '#c77dff' : '#ff8fab';
      ctx.lineWidth = w * 0.045; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * w * 0.2, -h * 0.3);
      ctx.quadraticCurveTo(Math.cos(a) * w * 0.42 + sway, -h * 0.75, Math.cos(a) * w * 0.5 + sway * 1.6, -h);
      ctx.stroke();
    }
  } else if (type === 'stall') {
    ctx.fillStyle = '#5e3a1e';
    ctx.fillRect(-w * 0.46, -h * 0.62, w * 0.92, h * 0.62);
    ctx.fillStyle = '#8a5a2b';
    ctx.fillRect(-w * 0.46, -h * 0.62, w * 0.92, h * 0.1);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 ? '#ffd166' : '#ef476f';
      ctx.beginPath();
      ctx.moveTo(-w * 0.54 + i * w * 0.18, -h * 0.62);
      ctx.lineTo(-w * 0.45 + i * w * 0.18, -h);
      ctx.lineTo(-w * 0.27 + i * w * 0.18, -h);
      ctx.lineTo(-w * 0.36 + i * w * 0.18, -h * 0.62);
      ctx.closePath(); ctx.fill();
    }
    const goods = ['#7fe7dc', '#ffb703', '#ff8fab', '#90e0ef'];
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = goods[i % 4];
      ctx.beginPath();
      ctx.arc(-w * 0.36 + i * w * 0.1, -h * 0.5 - (i % 3) * h * 0.05, w * 0.045, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ------------------------------------------------------------- track arches
function drawArch(ctx, palette, seg, clock) {
  const { x, y, w } = seg.p1;
  if (w < 26) return;
  const pillarW = Math.max(3, w * 0.11);
  const topY = y - w * 1.28;
  const leftX = x - w * 1.32;
  const rightX = x + w * 1.32;
  // pillars with shell capitals
  for (const px of [leftX, rightX]) {
    const grad = ctx.createLinearGradient(px - pillarW / 2, 0, px + pillarW / 2, 0);
    grad.addColorStop(0, shade(palette.arch, 0.65));
    grad.addColorStop(0.5, palette.arch);
    grad.addColorStop(1, shade(palette.arch, 0.8));
    ctx.fillStyle = grad;
    ctx.fillRect(px - pillarW / 2, topY, pillarW, y - topY);
    ctx.fillStyle = palette.archTrim;
    ctx.fillRect(px - pillarW * 0.75, topY + w * 0.06, pillarW * 1.5, Math.max(2, w * 0.05));
    ctx.beginPath(); ctx.arc(px, topY - w * 0.02, pillarW * 0.62, 0, Math.PI * 2); ctx.fill();
  }
  // banner beam with scalloped bunting
  const beamH = Math.max(10, w * 0.34);
  ctx.fillStyle = palette.banner;
  roundRect(ctx, leftX - pillarW * 0.4, topY - beamH * 0.4, (rightX - leftX) + pillarW * 0.8, beamH, beamH * 0.28);
  ctx.fill();
  ctx.strokeStyle = palette.archTrim;
  ctx.lineWidth = Math.max(1.5, w * 0.022);
  ctx.stroke();
  const fontPx = clamp(beamH * 0.52, 7, 44);
  ctx.fillStyle = palette.bannerText;
  ctx.font = `900 ${fontPx}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(seg.arch, x, topY + beamH * 0.12, (rightX - leftX) * 0.92);
  const flags = ['#ef476f', '#ffd166', '#7fe7dc', '#c77dff'];
  const flagN = 14;
  for (let i = 0; i < flagN; i++) {
    const fx = leftX + ((i + 0.5) / flagN) * (rightX - leftX);
    const sag = Math.sin((i / (flagN - 1)) * Math.PI) * w * 0.07;
    const flutter = Math.sin(clock * 5 + i * 1.4) * w * 0.012;
    ctx.fillStyle = flags[i % 4];
    ctx.beginPath();
    ctx.moveTo(fx - w * 0.045, topY + beamH * 0.62 + sag);
    ctx.lineTo(fx + w * 0.045, topY + beamH * 0.62 + sag);
    ctx.lineTo(fx + flutter, topY + beamH * 0.62 + sag + w * 0.11);
    ctx.closePath(); ctx.fill();
  }
}

// ------------------------------------------------------- furniture on road
function drawItemBox(ctx, x, y, size, clock, seed) {
  const bob = Math.sin(clock * 2.6 + seed * 3.1) * size * 0.1;
  const cy = y - size * 0.85 + bob;
  // shadow + glow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(x, y, size * 0.42, size * 0.13, 0, 0, Math.PI * 2); ctx.fill();
  const glow = ctx.createRadialGradient(x, cy, 2, x, cy, size * 1.05);
  glow.addColorStop(0, 'rgba(255,209,102,0.55)');
  glow.addColorStop(1, 'rgba(255,209,102,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, cy, size * 1.05, 0, Math.PI * 2); ctx.fill();
  // spinning crate: width breathes with the spin
  const spinW = size * (0.72 + Math.abs(Math.sin(clock * 2.2 + seed)) * 0.28);
  const grad = ctx.createLinearGradient(x - spinW / 2, cy - size / 2, x + spinW / 2, cy + size / 2);
  grad.addColorStop(0, '#ffe9a8'); grad.addColorStop(0.5, '#ffb703'); grad.addColorStop(1, '#fb8500');
  ctx.fillStyle = grad;
  roundRect(ctx, x - spinW / 2, cy - size / 2, spinW, size, size * 0.16); ctx.fill();
  ctx.strokeStyle = '#7f4f24'; ctx.lineWidth = Math.max(1, size * 0.045); ctx.stroke();
  ctx.strokeStyle = 'rgba(127,79,36,0.65)';
  ctx.beginPath();
  ctx.moveTo(x - spinW / 2, cy); ctx.lineTo(x + spinW / 2, cy);
  ctx.moveTo(x, cy - size / 2); ctx.lineTo(x, cy + size / 2);
  ctx.stroke();
  // pearl star at the heart of the crate
  ctx.fillStyle = '#ffffff';
  ctx.save();
  ctx.translate(x, cy);
  ctx.rotate(clock * 1.8 + seed);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const r = i % 2 ? size * 0.13 : size * 0.3;
    ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawTideRing(ctx, x, y, radius, clock) {
  const cy = y - radius * 1.05;
  const pulse = 1 + Math.sin(clock * 3.4) * 0.045;
  const r = radius * pulse;
  const glow = ctx.createRadialGradient(x, cy, r * 0.4, x, cy, r * 1.5);
  glow.addColorStop(0, 'rgba(127,231,220,0)');
  glow.addColorStop(0.75, 'rgba(127,231,220,0.4)');
  glow.addColorStop(1, 'rgba(127,231,220,0)');
  ctx.fillStyle = glow;
  ctx.beginPath(); ctx.arc(x, cy, r * 1.5, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.13);
  ctx.strokeStyle = '#7fe7dc';
  ctx.beginPath(); ctx.ellipse(x, cy, r, r * 1.08, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.lineWidth = Math.max(1, r * 0.05);
  ctx.strokeStyle = '#ffffff';
  ctx.beginPath(); ctx.ellipse(x, cy, r * 0.88, r * 0.95, 0, 0, Math.PI * 2); ctx.stroke();
  // orbiting sparkles
  ctx.fillStyle = '#ffd166';
  for (let i = 0; i < 6; i++) {
    const a = clock * 2.4 + (i / 6) * Math.PI * 2;
    const sx = x + Math.cos(a) * r;
    const sy = cy + Math.sin(a) * r * 1.08;
    ctx.beginPath(); ctx.arc(sx, sy, Math.max(1.2, r * 0.045), 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(x, y, r * 0.8, r * 0.16, 0, 0, Math.PI * 2); ctx.fill();
}

function drawBoostPad(ctx, seg, lane, clock) {
  const { p1, p2 } = seg;
  const cx1 = p1.x + lane * p1.w;
  const cx2 = p2.x + lane * p2.w;
  const w1 = p1.w * 0.3;
  const w2 = p2.w * 0.3;
  const glowPulse = 0.75 + Math.sin(clock * 6 + seg.index) * 0.25;
  polygon(ctx, cx1 - w1, p1.y, cx1 + w1, p1.y, cx2 + w2, p2.y, cx2 - w2, p2.y,
    `rgba(255,183,3,${0.5 * glowPulse})`);
  // chevrons pointing up the road
  ctx.fillStyle = `rgba(255,243,176,${0.9 * glowPulse})`;
  for (let i = 0; i < 2; i++) {
    const t = 0.25 + i * 0.45;
    const cx = cx1 + (cx2 - cx1) * t;
    const cy = p1.y + (p2.y - p1.y) * t;
    const cw = (w1 + (w2 - w1) * t) * 0.8;
    const ch = Math.max(2, (p1.y - p2.y) * 0.32);
    ctx.beginPath();
    ctx.moveTo(cx - cw, cy);
    ctx.lineTo(cx, cy - ch);
    ctx.lineTo(cx + cw, cy);
    ctx.lineTo(cx + cw * 0.55, cy);
    ctx.lineTo(cx, cy - ch * 0.55);
    ctx.lineTo(cx - cw * 0.55, cy);
    ctx.closePath(); ctx.fill();
  }
}

function drawCrabTrap(ctx, x, y, size, clock) {
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.beginPath(); ctx.ellipse(x, y, size * 0.55, size * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  const snap = Math.sin(clock * 6) * 0.18;
  ctx.strokeStyle = '#c1121f';
  ctx.lineWidth = Math.max(1.5, size * 0.07);
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.moveTo(x + side * size * 0.3, y - size * 0.18);
      ctx.lineTo(x + side * size * (0.55 + i * 0.08), y - size * (0.3 - i * 0.12));
      ctx.lineTo(x + side * size * (0.62 + i * 0.08), y);
      ctx.stroke();
    }
    // claw
    ctx.fillStyle = '#e63946';
    ctx.beginPath();
    ctx.ellipse(x + side * size * 0.52, y - size * 0.42, size * 0.2, size * 0.15, side * (0.6 + snap), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#e63946';
  ctx.beginPath(); ctx.ellipse(x, y - size * 0.26, size * 0.42, size * 0.3, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffb3ba';
  ctx.beginPath(); ctx.ellipse(x, y - size * 0.34, size * 0.26, size * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#1a1a2e';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(x + side * size * 0.14, y - size * 0.52, size * 0.055, 0, Math.PI * 2); ctx.fill();
  }
}

function drawInkSquid(ctx, x, y, size, clock) {
  const cy = y - size * 0.7;
  ctx.fillStyle = 'rgba(58,12,163,0.35)';
  ctx.beginPath(); ctx.ellipse(x, y, size * 0.5, size * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#3a0ca3';
  ctx.lineWidth = Math.max(1.5, size * 0.08);
  ctx.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const bx = x + (i / 4 - 0.5) * size * 0.7;
    const wig = Math.sin(clock * 11 + i * 1.8) * size * 0.14;
    ctx.beginPath();
    ctx.moveTo(bx, cy + size * 0.25);
    ctx.quadraticCurveTo(bx + wig, cy + size * 0.55, bx - wig, cy + size * 0.8);
    ctx.stroke();
  }
  const grad = ctx.createRadialGradient(x - size * 0.15, cy - size * 0.2, size * 0.1, x, cy, size * 0.62);
  grad.addColorStop(0, '#7b2cbf'); grad.addColorStop(1, '#240046');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(x - size * 0.42, cy + size * 0.3);
  ctx.quadraticCurveTo(x - size * 0.48, cy - size * 0.55, x, cy - size * 0.72);
  ctx.quadraticCurveTo(x + size * 0.48, cy - size * 0.55, x + size * 0.42, cy + size * 0.3);
  ctx.quadraticCurveTo(x, cy + size * 0.48, x - size * 0.42, cy + size * 0.3);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(x + side * size * 0.17, cy - size * 0.05, size * 0.11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#10002b';
    ctx.beginPath(); ctx.arc(x + side * size * 0.17, cy - size * 0.02, size * 0.055, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
  }
}

// --------------------------------------------------------------------- karts
// Rear three-quarter kart with driver, drawn in a box `w` wide anchored at
// the ground point (x, y). Used for rivals, the player and menu previews.
export function drawKart(ctx, x, y, w, kart, clock, opts = {}) {
  const h = w * 0.78;
  const tilt = (kart.drifting ? kart.driftDir * 0.1 : 0) + (kart.steerVis || 0) * 0.035;
  const spin = kart.spinT > 0 ? Math.sin((1.35 - kart.spinT) * 9) * 0.9 : 0;
  const bounce = Math.abs(kart.speed) > 400 ? Math.sin(clock * 26 + kart.id * 3) * w * 0.006 : 0;

  ctx.save();
  ctx.translate(x, y + bounce);
  // ground shadow
  ctx.fillStyle = 'rgba(0,20,30,0.38)';
  ctx.beginPath(); ctx.ellipse(0, -h * 0.02, w * 0.52, h * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(tilt + spin * 0.35);
  if (spin) ctx.scale(Math.max(0.25, Math.abs(Math.cos(spin * 2.2))), 1);

  // boost flames from twin exhausts
  if (kart.boostT > 0 || opts.flames) {
    for (const side of [-1, 1]) {
      const flick = 0.8 + Math.sin(clock * 42 + side * 2) * 0.3;
      const flameLen = h * 0.52 * flick;
      const grad = ctx.createLinearGradient(side * w * 0.2, -h * 0.16, side * w * 0.2, -h * 0.16 + flameLen);
      grad.addColorStop(0, 'rgba(255,255,255,0.95)');
      grad.addColorStop(0.35, 'rgba(255,183,3,0.9)');
      grad.addColorStop(1, 'rgba(251,133,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(side * w * 0.2 - w * 0.07, -h * 0.16);
      ctx.lineTo(side * w * 0.2 + w * 0.07, -h * 0.16);
      ctx.lineTo(side * w * 0.2, -h * 0.16 + flameLen);
      ctx.closePath(); ctx.fill();
    }
  }

  // rear wheels with hubcaps, front wheels peeking out
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#14181d';
    roundRect(ctx, side * w * 0.5 - w * 0.11, -h * 0.42, w * 0.22, h * 0.42, w * 0.07); ctx.fill();
    ctx.fillStyle = '#2b3238';
    roundRect(ctx, side * w * 0.5 - w * 0.11, -h * 0.42, w * 0.22, h * 0.13, w * 0.06); ctx.fill();
    ctx.fillStyle = '#e9ecef';
    ctx.beginPath(); ctx.arc(side * w * 0.5, -h * 0.2, w * 0.062, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.trim;
    ctx.beginPath(); ctx.arc(side * w * 0.5, -h * 0.2, w * 0.032, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14181d';
    roundRect(ctx, side * w * 0.44 - w * 0.07, -h * 0.52, w * 0.14, h * 0.3, w * 0.05); ctx.fill();
  }

  // body shell: wide rear deck tapering to the nose
  const bodyGrad = ctx.createLinearGradient(0, -h * 0.62, 0, -h * 0.05);
  bodyGrad.addColorStop(0, shade(kart.paint, 1.18));
  bodyGrad.addColorStop(0.55, kart.paint);
  bodyGrad.addColorStop(1, shade(kart.paint, 0.72));
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-w * 0.46, -h * 0.08);
  ctx.quadraticCurveTo(-w * 0.5, -h * 0.42, -w * 0.36, -h * 0.52);
  ctx.lineTo(-w * 0.2, -h * 0.62);
  ctx.lineTo(w * 0.2, -h * 0.62);
  ctx.lineTo(w * 0.36, -h * 0.52);
  ctx.quadraticCurveTo(w * 0.5, -h * 0.42, w * 0.46, -h * 0.08);
  ctx.quadraticCurveTo(0, h * 0.02, -w * 0.46, -h * 0.08);
  ctx.fill();
  // centre stripe + side pods
  ctx.fillStyle = kart.trim;
  ctx.beginPath();
  ctx.moveTo(-w * 0.09, -h * 0.62); ctx.lineTo(w * 0.09, -h * 0.62);
  ctx.lineTo(w * 0.13, -h * 0.1); ctx.lineTo(-w * 0.13, -h * 0.1);
  ctx.closePath(); ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = shade(kart.paint, 0.82);
    roundRect(ctx, side * w * 0.34 - w * 0.09, -h * 0.4, w * 0.18, h * 0.24, w * 0.05); ctx.fill();
  }
  // number plate
  ctx.fillStyle = '#f8f9fa';
  roundRect(ctx, -w * 0.13, -h * 0.36, w * 0.26, h * 0.2, w * 0.04); ctx.fill();
  ctx.strokeStyle = kart.trim; ctx.lineWidth = Math.max(1, w * 0.012); ctx.stroke();
  ctx.fillStyle = '#14213d';
  ctx.font = `900 ${Math.max(7, w * 0.16)}px "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(String(kart.id + 1), 0, -h * 0.255);
  // exhaust pipes
  ctx.fillStyle = '#495057';
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.arc(side * w * 0.2, -h * 0.13, w * 0.045, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#212529';
    ctx.beginPath(); ctx.arc(side * w * 0.2, -h * 0.13, w * 0.026, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#495057';
  }
  // rear wing on struts
  ctx.fillStyle = kart.trim;
  ctx.fillRect(-w * 0.3, -h * 0.72, w * 0.06, h * 0.16);
  ctx.fillRect(w * 0.24, -h * 0.72, w * 0.06, h * 0.16);
  const wingGrad = ctx.createLinearGradient(0, -h * 0.84, 0, -h * 0.68);
  wingGrad.addColorStop(0, shade(kart.trim, 1.5));
  wingGrad.addColorStop(1, kart.trim);
  ctx.fillStyle = wingGrad;
  roundRect(ctx, -w * 0.42, -h * 0.84, w * 0.84, h * 0.14, w * 0.05); ctx.fill();
  ctx.fillStyle = kart.paint;
  ctx.fillRect(-w * 0.42, -h * 0.765, w * 0.84, h * 0.032);

  // driver: suit torso, arms to the wheel, helmet with visor stripe
  ctx.fillStyle = kart.suit;
  ctx.beginPath();
  ctx.moveTo(-w * 0.17, -h * 0.58);
  ctx.quadraticCurveTo(-w * 0.19, -h * 0.86, 0, -h * 0.88);
  ctx.quadraticCurveTo(w * 0.19, -h * 0.86, w * 0.17, -h * 0.58);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = kart.suit;
  ctx.lineWidth = w * 0.085; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * w * 0.15, -h * 0.8);
    ctx.quadraticCurveTo(side * w * 0.3, -h * 0.72, side * w * 0.24, -h * 0.6);
    ctx.stroke();
    ctx.fillStyle = '#f1c27d';
    ctx.beginPath(); ctx.arc(side * w * 0.24, -h * 0.6, w * 0.045, 0, Math.PI * 2); ctx.fill();
  }
  const helmetR = w * 0.138;
  const helmetGrad = ctx.createRadialGradient(-helmetR * 0.4, -h * 1.06, helmetR * 0.2, 0, -h * 0.98, helmetR * 1.25);
  helmetGrad.addColorStop(0, shade(kart.helmet, 1.35));
  helmetGrad.addColorStop(1, shade(kart.helmet, 0.78));
  ctx.fillStyle = helmetGrad;
  ctx.beginPath(); ctx.arc(0, -h * 0.98, helmetR, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.trim;
  ctx.beginPath();
  ctx.ellipse(0, -h * 1.1, helmetR * 0.42, helmetR * 0.5, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-helmetR * 0.42, -h * 1.07, helmetR * 0.3, helmetR * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
  // goggle strap around the back of the helmet
  ctx.strokeStyle = 'rgba(20,30,45,0.85)';
  ctx.lineWidth = w * 0.035;
  ctx.beginPath(); ctx.arc(0, -h * 0.98, helmetR * 0.97, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();

  // bubble shield
  if (kart.shieldT > 0 || opts.shield) {
    const pulse = 1 + Math.sin(clock * 5) * 0.03;
    ctx.strokeStyle = 'rgba(127,231,220,0.9)';
    ctx.lineWidth = Math.max(1.5, w * 0.014);
    ctx.fillStyle = 'rgba(127,231,220,0.13)';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.52, w * 0.62 * pulse, h * 0.68 * pulse, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.beginPath(); ctx.ellipse(0, -h * 0.52, w * 0.62 * pulse, h * 0.68 * pulse, 0, Math.PI * 1.15, Math.PI * 1.55); ctx.stroke();
  }
  // jelly-zap arcs
  if (kart.zapT > 0) {
    ctx.strokeStyle = '#f72585';
    ctx.lineWidth = Math.max(1.5, w * 0.016);
    for (let i = 0; i < 4; i++) {
      const a = clock * 14 + i * 1.7;
      const sx = Math.cos(a) * w * 0.42;
      const sy = -h * 0.5 + Math.sin(a * 1.3) * h * 0.34;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.sin(a * 3) * w * 0.12, sy - h * 0.14);
      ctx.lineTo(sx + Math.cos(a * 2) * w * 0.1, sy - h * 0.26);
      ctx.stroke();
    }
  }
  ctx.restore();

  // rival name tag when close enough to read
  if (opts.nameTag && w > 46) {
    const label = kart.name;
    ctx.font = `800 ${clamp(w * 0.11, 10, 17)}px "Trebuchet MS", sans-serif`;
    const tw = ctx.measureText(label).width + 16;
    const ty = y - h * 1.32;
    ctx.fillStyle = kart.isPlayer ? 'rgba(255,207,63,0.92)' : 'rgba(4,34,46,0.72)';
    roundRect(ctx, x - tw / 2, ty - 11, tw, 22, 11); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#173a5e' : '#eaf6f6';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, x, ty + 1);
    ctx.fillStyle = kart.isPlayer ? 'rgba(255,207,63,0.92)' : 'rgba(4,34,46,0.72)';
    ctx.beginPath();
    ctx.moveTo(x - 6, ty + 10); ctx.lineTo(x + 6, ty + 10); ctx.lineTo(x, ty + 19);
    ctx.closePath(); ctx.fill();
  }
}

// ----------------------------------------------------------------- particles
function drawParticles(ctx, state, projectWorld, clock) {
  for (const p of state.particles) {
    const pos = projectWorld(p.progress, p.x, p.h);
    if (!pos) continue;
    const fade = 1 - p.age / p.life;
    const size = clamp(pos.w * p.size / 2600, 1.2, 13);
    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);
    ctx.fillStyle = p.color;
    if (p.kind === 'confetti') {
      ctx.translate(pos.x, pos.y);
      ctx.rotate(clock * 6 + p.progress);
      ctx.fillRect(-size, -size * 0.4, size * 2, size * 0.8);
    } else if (p.kind === 'bubble') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(pos.x, pos.y, size * 1.4, 0, Math.PI * 2); ctx.stroke();
    } else if (p.kind === 'flame') {
      ctx.beginPath(); ctx.arc(pos.x, pos.y, size * 1.6, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(pos.x, pos.y, size, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
}

// -------------------------------------------------------------------- scene
export function renderScene(ctx, state, view) {
  const { track, player } = state;
  const palette = track.def.palette;
  const clock = view.clock;
  const shakeX = state.shake > 0 ? (Math.sin(clock * 71) * state.shake * 9) : 0;
  const shakeY = state.shake > 0 ? (Math.cos(clock * 83) * state.shake * 6) : 0;

  ctx.save();
  ctx.translate(shakeX, shakeY);
  drawSky(ctx, palette, clock, view.skyOffset);

  const cameraZ = player.z - PLAYER_Z;
  const baseSegment = findSegment(track, cameraZ);
  const basePercent = ((cameraZ % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH / SEGMENT_LENGTH;
  const playerSegment = findSegment(track, player.z);
  const playerPercent = ((player.z % SEGMENT_LENGTH) + SEGMENT_LENGTH) % SEGMENT_LENGTH / SEGMENT_LENGTH;
  const playerY = playerSegment.y1 + (playerSegment.y2 - playerSegment.y1) * playerPercent;
  const cameraY = playerY + CAMERA_HEIGHT;

  let x = 0;
  let dx = -(baseSegment.curve * basePercent);
  let maxy = H;
  const drawn = [];
  for (let n = 0; n < DRAW_DISTANCE; n++) {
    const seg = track.segments[(baseSegment.index + n) % track.segments.length];
    const looped = seg.index < baseSegment.index;
    const camZ = cameraZ - (looped ? track.length : 0);
    seg.fog = 1 / Math.pow(Math.E, (n / DRAW_DISTANCE) * (n / DRAW_DISTANCE) * FOG_DENSITY);
    seg.clip = maxy;
    const dz1 = project(seg.p1, seg.y1, seg.z1, player.x * ROAD_WIDTH - x, cameraY, camZ);
    project(seg.p2, seg.y2, seg.z2, player.x * ROAD_WIDTH - x - dx, cameraY, camZ);
    x += dx;
    dx += seg.curve;
    if (dz1 <= CAMERA_DEPTH || seg.p2.y >= seg.p1.y || seg.p2.y >= maxy) continue;
    drawn.push(seg);
    maxy = seg.p1.y;
  }

  // road surface, back to front
  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    const { p1, p2 } = seg;
    const alt = seg.band === 1;
    // water either side of the causeway, with caustic sparkle bands
    ctx.fillStyle = alt ? palette.waterAlt : palette.water;
    ctx.fillRect(0, p2.y, W, p1.y - p2.y);
    if (seg.index % 5 === 0) {
      ctx.fillStyle = 'rgba(190,242,255,0.10)';
      const sparkleY = (p1.y + p2.y) / 2;
      ctx.fillRect((seg.index * 137) % W, sparkleY, 60 + (seg.index % 4) * 30, Math.max(1, (p1.y - p2.y) * 0.16));
      ctx.fillRect((seg.index * 389 + 300) % W, sparkleY, 44, Math.max(1, (p1.y - p2.y) * 0.13));
    }
    // sand shoulder, rumble strip, stone road
    polygon(ctx, p1.x - p1.w * 1.34, p1.y, p1.x + p1.w * 1.34, p1.y,
      p2.x + p2.w * 1.34, p2.y, p2.x - p2.w * 1.34, p2.y, alt ? palette.sandAlt : palette.sand);
    const rumble = alt ? palette.rumbleB : palette.rumbleA;
    polygon(ctx, p1.x - p1.w * 1.13, p1.y, p1.x - p1.w, p1.y, p2.x - p2.w, p2.y, p2.x - p2.w * 1.13, p2.y, rumble);
    polygon(ctx, p1.x + p1.w, p1.y, p1.x + p1.w * 1.13, p1.y, p2.x + p2.w * 1.13, p2.y, p2.x + p2.w, p2.y, rumble);
    polygon(ctx, p1.x - p1.w, p1.y, p1.x + p1.w, p1.y, p2.x + p2.w, p2.y, p2.x - p2.w, p2.y,
      alt ? palette.roadAlt : palette.road);
    // stone slab seams across the road
    if (seg.index % 2 === 0) {
      ctx.fillStyle = 'rgba(0,0,0,0.10)';
      ctx.fillRect(p1.x - p1.w, p1.y - Math.max(1, (p1.y - p2.y) * 0.14), p1.w * 2, Math.max(1, (p1.y - p2.y) * 0.14));
    }
    // lane dashes
    if (alt) {
      for (const lane of [-1 / 3, 1 / 3]) {
        const lw1 = Math.max(1, p1.w * 0.022);
        const lw2 = Math.max(1, p2.w * 0.022);
        polygon(ctx, p1.x + lane * p1.w - lw1, p1.y, p1.x + lane * p1.w + lw1, p1.y,
          p2.x + lane * p2.w + lw2, p2.y, p2.x + lane * p2.w - lw2, p2.y, palette.lane);
      }
    }
    // chequered start/finish line
    if (seg.startLine) {
      const cols = 10;
      for (let c = 0; c < cols; c++) {
        const t0 = -1 + (c / cols) * 2;
        const t1 = -1 + ((c + 1) / cols) * 2;
        polygon(ctx, p1.x + t0 * p1.w, p1.y, p1.x + t1 * p1.w, p1.y,
          p2.x + t1 * p2.w, p2.y, p2.x + t0 * p2.w, p2.y,
          (c + seg.index) % 2 ? '#14213d' : '#f8f9fa');
      }
    }
    if (seg.boostPads) for (const lane of seg.boostPads) drawBoostPad(ctx, seg, lane, clock);
    if (seg.fog < 0.98) {
      ctx.save();
      ctx.globalAlpha = 1 - seg.fog;
      ctx.fillStyle = palette.fog;
      ctx.fillRect(0, p2.y, W, p1.y - p2.y);
      ctx.restore();
    }
  }

  // helper: project a world point (progress, lane x, height) to screen
  const segByIndex = new Map(drawn.map((s) => [s.index, s]));
  function projectWorld(progress, laneX, height = 0) {
    const gap = progress - player.progress;
    if (gap < -PLAYER_Z + 260 || gap > DRAW_DISTANCE * SEGMENT_LENGTH) return null;
    if (gap <= 0) {
      const relZ = PLAYER_Z + gap;
      const scale = CAMERA_DEPTH / relZ;
      return {
        x: W / 2 + scale * (laneX - player.x) * ROAD_WIDTH * (W / 2),
        y: HORIZON + scale * (CAMERA_HEIGHT - height) * (H / 2),
        scale, w: scale * ROAD_WIDTH * (W / 2),
      };
    }
    const z = ((player.z + gap) % track.length + track.length) % track.length;
    const seg = segByIndex.get(Math.floor(z / SEGMENT_LENGTH));
    if (!seg) return null;
    const pct = (z % SEGMENT_LENGTH) / SEGMENT_LENGTH;
    const scale = seg.p1.scale + (seg.p2.scale - seg.p1.scale) * pct;
    const roadX = seg.p1.x + (seg.p2.x - seg.p1.x) * pct;
    const roadY = seg.p1.y + (seg.p2.y - seg.p1.y) * pct;
    const w = seg.p1.w + (seg.p2.w - seg.p1.w) * pct;
    return {
      x: roadX + laneX * w,
      y: roadY - scale * height * (H / 2),
      scale, w,
    };
  }

  // sprites, furniture and karts, back to front by segment
  const kartsBySegment = new Map();
  for (const kart of state.karts) {
    if (kart.isPlayer) continue;
    const gap = kart.progress - player.progress;
    if (gap <= 0 || gap > DRAW_DISTANCE * SEGMENT_LENGTH) continue;
    const idx = Math.floor(kart.z / SEGMENT_LENGTH);
    if (!kartsBySegment.has(idx)) kartsBySegment.set(idx, []);
    kartsBySegment.get(idx).push(kart);
  }

  for (let i = drawn.length - 1; i >= 0; i--) {
    const seg = drawn[i];
    const { p1 } = seg;
    if (seg.arch) {
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, seg.clip + 4); ctx.clip();
      drawArch(ctx, palette, seg, clock);
      ctx.restore();
    }
    for (const sprite of seg.sprites) {
      const size = SPRITE_SIZE[sprite.type];
      const destW = Math.min(320, p1.scale * size.w * sprite.scale * (W / 2));
      if (destW < 3) continue;
      const destX = p1.x + p1.scale * sprite.offset * ROAD_WIDTH * (W / 2);
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, seg.clip + 2); ctx.clip();
      if (sprite.flip) { ctx.translate(destX * 2, 0); ctx.scale(-1, 1); }
      drawRoadsideSprite(ctx, sprite.type, destX, p1.y, destW, clock, seg.index * 0.37 + sprite.offset);
      ctx.restore();
    }
    if (seg.itemBoxes) {
      for (const box of seg.itemBoxes) {
        if (box.taken) continue;
        const bx = p1.x + box.lane * p1.w;
        const size = clamp(p1.w * 0.21, 4, 96);
        if (size > 5) drawItemBox(ctx, bx, p1.y, size, clock, seg.index + box.lane);
      }
    }
    if (seg.ring !== null) {
      const rx = p1.x + seg.ring * p1.w;
      const radius = clamp(p1.w * 0.36, 5, 148);
      if (radius > 7) drawTideRing(ctx, rx, p1.y, radius, clock);
    }
    const segKarts = kartsBySegment.get(seg.index);
    if (segKarts) {
      for (const kart of segKarts) {
        const pos = projectWorld(kart.progress, kart.x, 0);
        if (!pos) continue;
        const kartW = clamp(pos.w * 0.34, 6, 460);
        drawKart(ctx, pos.x, pos.y, kartW, kart, clock, { nameTag: kartW > 70 });
      }
    }
  }

  // traps and ink squids in flight
  for (const trap of state.traps) {
    const pos = projectWorld(trap.progress, trap.x, 0);
    if (pos) drawCrabTrap(ctx, pos.x, pos.y, clamp(pos.w * 0.3, 5, 130), clock);
  }
  for (const shot of state.projectiles) {
    const pos = projectWorld(shot.progress, shot.x, 0);
    if (pos) drawInkSquid(ctx, pos.x, pos.y, clamp(pos.w * 0.34, 6, 150), clock);
  }

  drawParticles(ctx, state, projectWorld, clock);

  // rivals alongside or just behind the player, drawn at true scale
  const alongside = state.karts
    .filter((k) => !k.isPlayer && k.progress - player.progress <= 0 && k.progress - player.progress > -PLAYER_Z + 300)
    .sort((a, b) => a.progress - b.progress);
  for (const kart of alongside) {
    const pos = projectWorld(kart.progress, kart.x, 0);
    if (!pos) continue;
    drawKart(ctx, pos.x, pos.y, clamp(pos.w * 0.34, 6, 520), kart, clock, { nameTag: true });
  }

  // the player's kart, hero of the frame
  const playerW = 318;
  const playerScreenX = W / 2 + player.steerVis * 26 + (player.drifting ? player.driftDir * 18 : 0);
  drawKart(ctx, playerScreenX, H + 6, playerW, player, clock, {});

  // speed lines and boost vignette
  const speedPercent = clamp(player.speed / MAX_SPEED, 0, 1.5);
  if (speedPercent > 0.92) {
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${(speedPercent - 0.92) * 0.55})`;
    ctx.lineWidth = 2.4;
    for (let i = 0; i < 18; i++) {
      const side = i % 2 ? 1 : -1;
      const yy = (i * 53 + clock * 900) % H;
      const len = 40 + (i % 5) * 26;
      const xx = side > 0 ? W - (i * 37) % 190 : (i * 37) % 190;
      ctx.beginPath();
      ctx.moveTo(xx, yy);
      ctx.lineTo(xx + side * len * 0.4, yy + len * 0.22);
      ctx.stroke();
    }
    ctx.restore();
  }
  if (player.boostT > 0) {
    const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.62);
    vg.addColorStop(0, 'rgba(255,183,3,0)');
    vg.addColorStop(1, 'rgba(255,140,0,0.20)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
  }
  // ink splat over the camera
  if (state.inkT > 0) {
    ctx.save();
    ctx.globalAlpha = clamp(state.inkT, 0, 0.92);
    ctx.fillStyle = '#160a2e';
    const rng = makeRng(1234);
    for (let i = 0; i < 26; i++) {
      const bx = rng() * W;
      const by = rng() * H;
      const br = 26 + rng() * 120;
      ctx.beginPath(); ctx.arc(bx, by, br, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}
