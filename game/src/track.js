// track.js — circuit construction for Glass Reef GP.
// Turns a circuit plan (straights, curves, hills) into the segment list the
// pseudo-3D renderer projects, and seeds the roadside dressing, item rows,
// tide rings, boost pads and landmark arches along the lap.

import { SEGMENT_LENGTH, RUMBLE_LENGTH, makeRng, clamp } from './config.js';

const LANES = [-0.62, 0, 0.62];   // item-box / ring lanes, in road half-widths

function lastY(segments) {
  return segments.length === 0 ? 0 : segments[segments.length - 1].y2;
}

function addSegment(segments, curve, y) {
  const n = segments.length;
  segments.push({
    index: n,
    curve,
    y1: lastY(segments),
    y2: y,
    z1: n * SEGMENT_LENGTH,
    z2: (n + 1) * SEGMENT_LENGTH,
    band: Math.floor(n / RUMBLE_LENGTH) % 2,
    sprites: [],        // roadside dressing: {type, offset, scale, flip}
    itemBoxes: null,    // [{lane, taken, respawnAt}] on item-row segments
    ring: null,         // tide ring lane offset, or null
    boostPads: null,    // [lane, ...] chevron pads on this segment
    arch: null,         // landmark banner text when an arch spans the road
    startLine: false,
    fog: 0,
    clip: 0,
    // projected screen corners, filled by the renderer each frame
    p1: { x: 0, y: 0, w: 0, scale: 0 },
    p2: { x: 0, y: 0, w: 0, scale: 0 },
  });
}

// One plan row: ease the curve and hill in, hold them, ease them out.
function addRoad(segments, enter, hold, leave, curve, hill) {
  const startY = lastY(segments);
  const endY = startY + hill * SEGMENT_LENGTH;
  const total = enter + hold + leave;
  for (let n = 0; n < enter; n++) {
    addSegment(segments, curve * (n / enter),
      startY + (endY - startY) * easeInOut(n / total));
  }
  for (let n = 0; n < hold; n++) {
    addSegment(segments, curve,
      startY + (endY - startY) * easeInOut((enter + n) / total));
  }
  for (let n = 0; n < leave; n++) {
    addSegment(segments, curve * (1 - n / leave),
      startY + (endY - startY) * easeInOut((enter + hold + n) / total));
  }
}

function easeInOut(t) { return t * t * (3 - 2 * t); }

// Close the loop: blend the final hill back to the start height so the lap
// joins seamlessly under the start gantry.
function closeLoop(segments) {
  const startY = segments[0].y1;
  const endY = lastY(segments);
  const blend = Math.min(40, segments.length);
  for (let i = 0; i < blend; i++) {
    const seg = segments[segments.length - blend + i];
    const t = (i + 1) / blend;
    seg.y2 = seg.y2 + (startY - endY) * easeInOut(t);
    if (i + 1 < blend) segments[segments.length - blend + i + 1].y1 = seg.y2;
  }
  segments[segments.length - 1].y2 = startY;
}

function dressRoadside(segments, trackDef, rng) {
  const deco = trackDef.deco;
  for (let n = 6; n < segments.length; n++) {
    const seg = segments[n];
    // lantern posts march along both edges so speed reads at a glance
    if (n % 13 === 0) {
      seg.sprites.push({ type: 'lantern', offset: -1.55, scale: 1, flip: false });
      seg.sprites.push({ type: 'lantern', offset: 1.55, scale: 1, flip: true });
    }
    // scattered reef dressing, kept clear of the racing surface
    if (rng() < 0.62) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({
        type: deco[Math.floor(rng() * deco.length)],
        offset: side * (2.1 + rng() * 3.4),
        scale: 0.8 + rng() * 1.5,
        flip: rng() < 0.5,
      });
    }
    if (rng() < 0.3) {
      const side = rng() < 0.5 ? -1 : 1;
      seg.sprites.push({
        type: deco[Math.floor(rng() * deco.length)],
        offset: side * (5.5 + rng() * 6),
        scale: 1.6 + rng() * 2.2,
        flip: rng() < 0.5,
      });
    }
  }
}

function placeRaceFurniture(segments, trackDef, rng) {
  const total = segments.length;
  // item rows: a row of three floating crates every ~24 segments, keeping
  // the start straight and the grid approach clear of furniture
  for (let n = 210; n < total - 120; n += 310) {
    segments[n].itemBoxes = LANES.map((lane) => ({ lane, taken: false, respawnAt: 0 }));
  }
  // tide rings: thread the glowing ring for a surge of boost
  for (let n = 430; n < total - 120; n += 270) {
    segments[n].ring = LANES[Math.floor(rng() * LANES.length)];
  }
  // boost pads in pairs, favouring corner exits
  for (let n = 650; n < total - 120; n += 430) {
    segments[n].boostPads = [LANES[Math.floor(rng() * 3)], LANES[Math.floor(rng() * 3)]];
  }
  // landmark arches with banners, evenly around the lap
  const names = trackDef.landmarks;
  names.forEach((name, i) => {
    const at = Math.floor(((i + 0.5) / names.length) * total) % total;
    segments[at].arch = name;
  });
  // the start/finish gantry and its chequered line
  segments[2].arch = trackDef.name.toUpperCase();
  for (let n = 0; n < 3; n++) segments[n].startLine = true;
}

// Top-down outline for the minimap: integrate the curve into a heading and
// walk the lap, then normalise into a unit box.
function buildMinimapOutline(segments) {
  const points = [];
  let heading = -Math.PI / 2;
  let x = 0; let y = 0;
  // A constant turn bias closes the lap into a circuit loop while each
  // segment's curve bends the outline in or out, so the map keeps the
  // character of the real corners without wandering off.
  const baseTurn = (Math.PI * 2) / segments.length;
  for (const seg of segments) {
    heading += baseTurn + seg.curve * 0.0011;
    x += Math.cos(heading);
    y += Math.sin(heading);
    points.push({ x, y });
  }
  // distribute any closure drift evenly so start and finish meet
  const driftX = x / points.length;
  const driftY = y / points.length;
  points.forEach((p, i) => { p.x -= driftX * (i + 1); p.y -= driftY * (i + 1); });
  // smooth the walked outline so the map reads as a circuit, not a scribble
  const smoothed = points.map((p, i) => {
    let sx = 0; let sy = 0; let count = 0;
    for (let j = -40; j <= 40; j += 8) {
      const q = points[(i + j + points.length) % points.length];
      sx += q.x; sy += q.y; count++;
    }
    return { x: sx / count, y: sy / count };
  });
  let sMinX = Infinity; let sMaxX = -Infinity; let sMinY = Infinity; let sMaxY = -Infinity;
  for (const p of smoothed) {
    sMinX = Math.min(sMinX, p.x); sMaxX = Math.max(sMaxX, p.x);
    sMinY = Math.min(sMinY, p.y); sMaxY = Math.max(sMaxY, p.y);
  }
  const spanX = Math.max(1, sMaxX - sMinX);
  const spanY = Math.max(1, sMaxY - sMinY);
  // normalise each axis independently so the outline fills the minimap panel
  return smoothed.map((p) => ({
    x: 0.07 + ((p.x - sMinX) / spanX) * 0.86,
    y: 0.07 + ((p.y - sMinY) / spanY) * 0.86,
  }));
}

export function buildTrack(trackDef, seed = 7) {
  const segments = [];
  // plan rows are authored compactly, then stretched so a lap runs ~40s
  const STRETCH = 1.9;
  for (const [enter, hold, leave, curve, hill] of trackDef.plan) {
    addRoad(segments,
      Math.round(enter * STRETCH), Math.round(hold * STRETCH),
      Math.round(leave * STRETCH), curve, hill);
  }
  closeLoop(segments);
  const rng = makeRng(seed * 1000 + trackDef.id.length * 131);
  dressRoadside(segments, trackDef, rng);
  placeRaceFurniture(segments, trackDef, rng);
  return {
    def: trackDef,
    segments,
    length: segments.length * SEGMENT_LENGTH,
    minimap: buildMinimapOutline(segments),
  };
}

export function findSegment(track, z) {
  const n = track.segments.length;
  const idx = Math.floor(z / SEGMENT_LENGTH) % n;
  return track.segments[idx < 0 ? idx + n : idx];
}

// Advance a distance along the loop, wrapping at the start line.
export function wrapDistance(z, delta, trackLength) {
  let result = (z + delta) % trackLength;
  if (result < 0) result += trackLength;
  return result;
}

// Signed shortest gap from a to b along the loop (positive = b is ahead).
export function loopGap(a, b, trackLength) {
  let gap = (b - a) % trackLength;
  if (gap > trackLength / 2) gap -= trackLength;
  if (gap < -trackLength / 2) gap += trackLength;
  return gap;
}

export function segmentCurveAt(track, z) {
  return findSegment(track, z).curve;
}

// How sharp the road bends over the next stretch — AI braking and the
// "corner ahead" chevrons both read this.
export function upcomingCurve(track, z, lookaheadSegments = 14) {
  let worst = 0;
  for (let i = 0; i < lookaheadSegments; i++) {
    const seg = findSegment(track, z + i * SEGMENT_LENGTH);
    if (Math.abs(seg.curve) > Math.abs(worst)) worst = seg.curve;
  }
  return clamp(worst, -6, 6);
}
