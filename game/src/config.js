// config.js — Glass Reef GP data tables: circuits, racers, items, difficulties.
// Everything the menus, simulation and renderer agree on lives here, so a new
// circuit or item is a data row, not a code change.

// ---------------------------------------------------------------- constants
export const VIEW = { width: 1280, height: 480 };
export const SEGMENT_LENGTH = 200;          // world units per road segment
export const RUMBLE_LENGTH = 3;             // segments per rumble-strip band
export const ROAD_WIDTH = 2100;             // half-width of the causeway
export const CAMERA_HEIGHT = 1150;
export const CAMERA_DEPTH = 0.84;           // 1 / tan(fov/2), tuned for 1280x480
export const PLAYER_Z = CAMERA_HEIGHT * CAMERA_DEPTH;
export const DRAW_DISTANCE = 110;           // segments rendered ahead
export const FOG_DENSITY = 4.2;
export const MAX_SPEED = SEGMENT_LENGTH * 46;   // world units per second
export const TOTAL_LAPS = 3;
export const FIELD_SIZE = 8;                // player + 7 rivals

// ------------------------------------------------------------------- racers
// Original rival cast: name, kart paint, helmet, suit trim and driving style.
// skill scales top speed, aggression scales item use and lane blocking.
export const RACERS = [
  { name: 'YOU',     paint: '#ffcf3f', trim: '#173a5e', helmet: '#ff5d47', suit: '#1d6fb8', skill: 1.00, aggression: 0.5 },
  { name: 'MARINA',  paint: '#ff5d7a', trim: '#5e1730', helmet: '#ffe9f0', suit: '#b81d4e', skill: 0.985, aggression: 0.8 },
  { name: 'CAPT. BRINE', paint: '#2ec4b6', trim: '#0b3d39', helmet: '#083b4c', suit: '#0e7c86', skill: 0.975, aggression: 0.6 },
  { name: 'PEARL',   paint: '#f4f1de', trim: '#8a6d3b', helmet: '#e07a5f', suit: '#3d405b', skill: 0.99, aggression: 0.45 },
  { name: 'INKY',    paint: '#5e60ce', trim: '#1c1d4d', helmet: '#11112e', suit: '#7400b8', skill: 0.97, aggression: 0.95 },
  { name: 'CORAL',   paint: '#ff8c42', trim: '#6e2b06', helmet: '#fff3e2', suit: '#c75109', skill: 0.965, aggression: 0.7 },
  { name: 'BARNACLE', paint: '#7fb069', trim: '#274018', helmet: '#e9f5db', suit: '#386641', skill: 0.955, aggression: 0.4 },
  { name: 'MEDUSA', paint: '#c77dff', trim: '#3c096c', helmet: '#f3d8ff', suit: '#7b2cbf', skill: 0.98, aggression: 0.85 },
];

// Player paint choices on the select screen (index 0 is the default gold).
export const PLAYER_PAINTS = [
  { name: 'Sun Gold', paint: '#ffcf3f', trim: '#173a5e', helmet: '#ff5d47' },
  { name: 'Reef Red', paint: '#ef476f', trim: '#4a0e24', helmet: '#ffd166' },
  { name: 'Lagoon',   paint: '#06d6a0', trim: '#04473a', helmet: '#073b4c' },
  { name: 'Violet',   paint: '#9d4edd', trim: '#2b0a45', helmet: '#e0aaff' },
  { name: 'Pearl White', paint: '#f8f9fa', trim: '#495057', helmet: '#118ab2' },
];

// -------------------------------------------------------------------- items
// Six sea-creature items. `weight(position)` shapes the roulette: leaders get
// defence, the back of the field gets the comeback tools.
export const ITEMS = {
  shield: { id: 'shield', name: 'Bubble Shield', icon: '◯', color: '#7fe7dc',
            blurb: 'Blocks one hit', weight: (p) => (p <= 3 ? 5 : 3) },
  surge:  { id: 'surge', name: 'Starfish Surge', icon: '★', color: '#ffb703',
            blurb: 'A burst of speed', weight: () => 4 },
  ink:    { id: 'ink', name: 'Ink Squid', icon: '✦', color: '#c39bff',
            blurb: 'Spins the kart ahead', weight: (p) => (p === 1 ? 1 : 4) },
  crab:   { id: 'crab', name: 'Crab Trap', icon: '✂', color: '#e63946',
            blurb: 'Drop it behind you', weight: (p) => (p <= 4 ? 4 : 2) },
  zap:    { id: 'zap', name: 'Jelly Zap', icon: 'ϟ', color: '#f72585',
            blurb: 'Stings nearby rivals', weight: (p) => (p >= 5 ? 4 : 1) },
  conch:  { id: 'conch', name: 'Golden Conch', icon: '♛', color: '#ffd60a',
            blurb: 'Mega boost, untouchable', weight: (p) => (p >= 6 ? 3 : 0) },
};
export const ITEM_IDS = Object.keys(ITEMS);

// --------------------------------------------------------------- difficulty
export const DIFFICULTIES = [
  { id: 'calm',   name: 'Calm Tide',  aiSpeed: 0.875, aiItems: 0.5, rubber: 0.55,
    blurb: 'Learn the causeways' },
  { id: 'brisk',  name: 'Brisk Current', aiSpeed: 0.94, aiItems: 0.85, rubber: 0.8,
    blurb: 'A fair fight for the cup' },
  { id: 'maelstrom', name: 'Maelstrom', aiSpeed: 0.995, aiItems: 1.25, rubber: 1.0,
    blurb: 'Rivals at full sail' },
];

// ------------------------------------------------------------------ circuits
// Each circuit is a plan of straights, curves and hills plus a palette.
// plan rows: [enter, hold, leave, curve, hill] in segments; curve sign bends
// right when positive. Landmarks name the arch banners along the lap.
export const TRACKS = [
  {
    id: 'glass-reef',
    name: 'Glass Reef Causeway',
    cup: 'Reef Cup · Race 1',
    blurb: 'A stone causeway under the great dome. Thread the tide rings!',
    laps: TOTAL_LAPS,
    plan: [
      [25, 25, 25, 0, 0], [30, 30, 30, 2.2, 8], [25, 25, 25, 0, -6],
      [30, 30, 30, -3.4, 12], [20, 20, 20, 0, 4], [35, 35, 35, 4.2, -14],
      [25, 25, 25, -1.6, 0], [30, 30, 30, 0, 18], [30, 30, 30, -4.6, -10],
      [25, 25, 25, 2.6, 6], [40, 40, 40, 0, -4],
    ],
    palette: {
      skyTop: '#062f4d', skyMid: '#0a5e7a', skyLow: '#37b6a2', sun: '#fff3b0',
      water: '#0b6e7e', waterAlt: '#0d7d8c', sand: '#e9d8a6', sandAlt: '#dfc98d',
      road: '#8d99ae', roadAlt: '#828fa3', rumbleA: '#ef476f', rumbleB: '#f8f9fa',
      lane: '#f1fa8c', fog: '#2a9d8f', silhouette: '#07405c', arch: '#0e7c86',
      archTrim: '#ffd166', banner: '#073b4c', bannerText: '#ffe9a8',
    },
    landmarks: ['GLASS REEF', 'TIDE RING STRAIGHT', 'CORAL HAIRPIN', 'THE DOME GATE'],
    deco: ['coral', 'kelp', 'rock', 'lantern', 'shell', 'anemone'],
  },
  {
    id: 'kelp-canyon',
    name: 'Kelp Canyon Run',
    cup: 'Reef Cup · Race 2',
    blurb: 'Dusk light, tall kelp, blind crests. Drift the canyon walls.',
    laps: TOTAL_LAPS,
    plan: [
      [20, 20, 20, 0, 10], [35, 35, 35, -4.8, -16], [20, 20, 20, 3.0, 6],
      [30, 30, 30, 5.2, 14], [25, 25, 25, 0, -20], [35, 35, 35, -2.4, 8],
      [20, 20, 20, -5.6, 0], [30, 30, 30, 1.8, 16], [35, 35, 35, 4.4, -12],
      [30, 30, 30, 0, 0],
    ],
    palette: {
      skyTop: '#1d3557', skyMid: '#386641', skyLow: '#f4a259', sun: '#ffd166',
      water: '#14532d', waterAlt: '#1a6338', sand: '#d9c58a', sandAlt: '#cdb276',
      road: '#6b705c', roadAlt: '#606550', rumbleA: '#f4a259', rumbleB: '#fefae0',
      lane: '#ffe5b4', fog: '#588157', silhouette: '#12291c', arch: '#386641',
      archTrim: '#ffd166', banner: '#1d3557', bannerText: '#ffe5b4',
    },
    landmarks: ['KELP CANYON', 'THE BLIND CREST', 'AMBER BEND', 'CANYON MOUTH'],
    deco: ['kelp', 'kelp', 'rock', 'lantern', 'coral', 'shell'],
  },
  {
    id: 'sunken-bell',
    name: 'Sunken Bell Market',
    cup: 'Reef Cup · Final',
    blurb: 'Lanterns, stalls and the great bell. The cup is decided here.',
    laps: TOTAL_LAPS,
    plan: [
      [25, 25, 25, 1.8, 0], [25, 25, 25, -3.2, 10], [20, 20, 20, 0, -8],
      [35, 35, 35, 5.6, 6], [20, 20, 20, -1.4, 18], [30, 30, 30, -5.0, -14],
      [25, 25, 25, 2.8, 0], [30, 30, 30, 0, 12], [35, 35, 35, -4.0, -6],
      [25, 25, 25, 3.6, 4], [30, 30, 30, 0, -10],
    ],
    palette: {
      skyTop: '#10002b', skyMid: '#3c096c', skyLow: '#7b2cbf', sun: '#e0aaff',
      water: '#240046', waterAlt: '#2d0552', sand: '#cdb4db', sandAlt: '#bfa3d1',
      road: '#5a189a', roadAlt: '#52157f', rumbleA: '#ffcf3f', rumbleB: '#10002b',
      lane: '#ffc8dd', fog: '#5a189a', silhouette: '#1a0533', arch: '#7b2cbf',
      archTrim: '#ffcf3f', banner: '#240046', bannerText: '#ffcf3f',
    },
    landmarks: ['SUNKEN BELL', 'LANTERN ROW', 'THE NIGHT MARKET', 'BELL TOWER TURN'],
    deco: ['lantern', 'stall', 'coral', 'rock', 'anemone', 'shell'],
  },
];

// ------------------------------------------------------------- seeded random
// Deterministic PRNG (mulberry32) so screenshot scenes and item rolls in a
// seeded race are reproducible byte for byte.
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}
export function lerp(a, b, t) { return a + (b - a) * t; }
export function overlap(x1, w1, x2, w2, percent = 1) {
  const half = percent / 2;
  return !(x1 + w1 * half < x2 - w2 * half || x1 - w1 * half > x2 + w2 * half);
}
export function formatRaceTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.--';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
}
export function ordinal(place) {
  return ['1ST', '2ND', '3RD', '4TH', '5TH', '6TH', '7TH', '8TH'][place - 1] || `${place}TH`;
}
