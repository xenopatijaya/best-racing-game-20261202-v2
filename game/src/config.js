// Tuning tables for EMBER COAST GP 2: view size, race format, the four
// player cars, the seven rival drivers, game modes and difficulties.
// Everything the simulation and the renderer need as numbers lives here so
// the other files stay about logic.

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;
export const STEP = 1 / 60;
export const RACE_LAPS = 3;
export const FIELD_SIZE = 8;

/** World units shown across the screen at base zoom; the camera eases out at speed. */
export const CAMERA_BASE_WIDTH = 660;
export const ROAD_HALF_WIDTH = 60;
export const BARRIER_MARGIN = 40;

/** Player cars: same physics, different trade-offs the menu stat bars show. */
export const PLAYER_CARS = [
  {
    id: 'kestrel',
    name: 'KESTREL GT',
    kind: 'gt',
    blurb: 'Balanced grand tourer. Forgiving everywhere, master of nowhere.',
    topSpeed: 332,
    accel: 158,
    brake: 300,
    grip: 7.4,
    steerRate: 2.55,
    body: '#e63b2e',
    trim: '#ffd23f',
    dark: '#8f1d14',
    stats: { speed: 7, accel: 7, grip: 7 },
  },
  {
    id: 'viper',
    name: 'VIPER F',
    kind: 'formula',
    blurb: 'Open-wheel rocket. Fastest in a straight line, nervous on the limit.',
    topSpeed: 358,
    accel: 146,
    brake: 330,
    grip: 6.1,
    steerRate: 2.85,
    body: '#2e7de6',
    trim: '#eaf6ff',
    dark: '#173f73',
    stats: { speed: 10, accel: 6, grip: 5 },
  },
  {
    id: 'badger',
    name: 'BADGER R',
    kind: 'rally',
    blurb: 'Rally hatch with claws. Launches hard and drifts like it means it.',
    topSpeed: 316,
    accel: 176,
    brake: 285,
    grip: 8.6,
    steerRate: 2.7,
    body: '#37b24d',
    trim: '#fff3bf',
    dark: '#1d5c2a',
    stats: { speed: 6, accel: 9, grip: 10 },
  },
  {
    id: 'orca',
    name: 'ORCA P',
    kind: 'prototype',
    blurb: 'Low, wide prototype. Huge top speed and grip, lazy off the line.',
    topSpeed: 350,
    accel: 132,
    brake: 318,
    grip: 8.1,
    steerRate: 2.5,
    body: '#151a21',
    trim: '#22d3ee',
    dark: '#05070a',
    stats: { speed: 9, accel: 5, grip: 9 },
  },
];

/** Rival drivers: name, colours, silhouette and base pace (1 = player-car pace). */
export const RIVALS = [
  { name: 'VEX', kind: 'formula', body: '#7b2ff7', trim: '#f3e8ff', dark: '#3d1478', skill: 0.995, aggression: 0.85 },
  { name: 'MIRA', kind: 'gt', body: '#f76707', trim: '#fff4e6', dark: '#7a3403', skill: 0.983, aggression: 0.55 },
  { name: 'KODA', kind: 'rally', body: '#e64980', trim: '#fff0f6', dark: '#701c3d', skill: 0.974, aggression: 0.7 },
  { name: 'JUNO', kind: 'gt', body: '#15aabf', trim: '#e3fafc', dark: '#0b4a54', skill: 0.966, aggression: 0.45 },
  { name: 'RHEA', kind: 'formula', body: '#fab005', trim: '#fff9db', dark: '#7a5603', skill: 0.958, aggression: 0.75 },
  { name: 'TAJ', kind: 'prototype', body: '#4dabf7', trim: '#e7f5ff', dark: '#1c4a73', skill: 0.949, aggression: 0.5 },
  { name: 'SOL', kind: 'gt', body: '#e9ecef', trim: '#343a40', dark: '#868e96', skill: 0.94, aggression: 0.4 },
];

/** Game modes shown on the title menu. */
export const MODES = [
  { id: 'single', name: 'SINGLE RACE', blurb: 'One race, one circuit, bragging rights.' },
  { id: 'championship', name: 'CHAMPIONSHIP', blurb: '3 rounds — Ember, Quarry, Volcano. Points decide the title.' },
  { id: 'timetrial', name: 'TIME TRIAL', blurb: 'Solo against your best-lap ghost and the clock.' },
];

/** Difficulty: scales rival pace and how hard the field rubber-bands. */
export const DIFFICULTIES = [
  { id: 'rookie', name: 'ROOKIE', pace: 0.935, rubber: 0.4 },
  { id: 'pro', name: 'PRO', pace: 1.0, rubber: 1.0 },
  { id: 'legend', name: 'LEGEND', pace: 1.035, rubber: 1.5 },
];

/** Championship points for P1..P8. */
export const CHAMP_POINTS = [25, 18, 15, 12, 10, 8, 6, 4];

export const BEST_KEY = 'ember-coast-gp-best-v2';

/** Display speed: world units per second read as km/h on the HUD. */
export function speedToKmh(unitsPerSecond) {
  return Math.round(Math.abs(unitsPerSecond) * 0.88);
}

/** Gear 1..6 from display speed, for the speedometer. */
export function gearFor(kmh) {
  if (kmh < 55) return 1;
  if (kmh < 105) return 2;
  if (kmh < 165) return 3;
  if (kmh < 230) return 4;
  if (kmh < 295) return 5;
  return 6;
}

/** RPM fraction 0..1 within the current gear band. */
export function rpmFor(kmh) {
  const bands = [0, 55, 105, 165, 230, 295, 360];
  const g = gearFor(kmh);
  const lo = bands[g - 1];
  const hi = bands[g];
  return Math.max(0, Math.min(1, (kmh - lo) / (hi - lo)));
}

/** Seconds as m:ss.mmm for lap and race clocks. */
export function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '--:--.---';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  const whole = Math.floor(rest);
  const millis = Math.floor((rest - whole) * 1000);
  return `${minutes}:${String(whole).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Gap seconds as +s.mmm. */
export function formatGap(seconds) {
  if (!Number.isFinite(seconds)) return '--';
  return `+${seconds.toFixed(3)}`;
}

/** Signed delta seconds as -0.432 / +1.205 for the time-trial readout. */
export function formatDelta(seconds) {
  if (!Number.isFinite(seconds)) return '--.---';
  const sign = seconds < 0 ? '-' : '+';
  return `${sign}${Math.abs(seconds).toFixed(3)}`;
}
