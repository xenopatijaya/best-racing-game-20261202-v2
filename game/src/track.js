// Circuit geometry: three hand-shaped closed loops turned into sampled
// centrelines with tangents, curvature, a racing line and corner apexes.
// The simulation asks this file where the road is; the renderer asks it
// where to paint. Each circuit's silhouette is unmistakable at card size:
// Ember is a smooth coastal loop, Quarry zigzags in angular switchbacks,
// Volcano loops a tight hairpin around a lava pool then esses home.

import { ROAD_HALF_WIDTH } from './config.js';

const SAMPLES_PER_SEGMENT = 80;

/** The three circuits. Control points run clockwise; the start line sits on segment 0, mid-straight. */
export const TRACK_DEFS = [
  {
    id: 'ember',
    name: 'EMBER COAST GP',
    tagline: 'Sunset sweepers, one mean hairpin',
    theme: 'coast',
    points: [
      [740, 1372], [1250, 1380], [1750, 1330], [2150, 1160], [2350, 840],
      [2200, 520], [1850, 380], [1500, 440], [1240, 300], [900, 320],
      [620, 480], [470, 710], [600, 960], [450, 1160], [320, 1340], [420, 1368],
    ],
    corners: [
      { at: 0.16, label: 'COAST SWEEPER' },
      { at: 0.38, label: 'THE ESSES' },
      { at: 0.62, label: 'EMBER HAIRPIN' },
      { at: 0.84, label: 'PIT BEND' },
    ],
  },
  {
    id: 'quarry',
    name: 'QUARRY SWITCHBACKS',
    tagline: 'Angular zigzags — brake early or eat dust',
    theme: 'quarry',
    points: [
      [760, 1362], [1280, 1380], [1720, 1310], [2050, 1160], [1750, 940],
      [2150, 810], [1880, 600], [2240, 440], [2150, 320], [1650, 300],
      [1400, 270], [1050, 320], [760, 480], [600, 740], [690, 990],
      [560, 1120], [380, 1280], [440, 1358],
    ],
    corners: [
      { at: 0.14, label: 'CHICANE' },
      { at: 0.36, label: 'SWITCHBACKS' },
      { at: 0.58, label: 'ROCKFALL' },
      { at: 0.82, label: 'DUST BOWL' },
    ],
  },
  {
    id: 'volcano',
    name: 'VOLCANO RIM GP',
    tagline: 'Dusk on basalt — lava hairpin, ash esses',
    theme: 'volcano',
    points: [
      [800, 1385], [1300, 1390], [1750, 1320], [2100, 1150], [2280, 900],
      [2220, 620], [2080, 440], [1900, 420], [1780, 540], [1840, 700],
      [1700, 780], [1520, 660], [1320, 770], [1120, 650], [920, 750],
      [720, 630], [520, 800], [560, 1050], [420, 1200], [330, 1305], [430, 1378],
    ],
    corners: [
      { at: 0.08, label: 'CRATER STRAIGHT' },
      { at: 0.42, label: 'LAVA HAIRPIN' },
      { at: 0.68, label: 'ASH ESSES' },
      { at: 0.88, label: 'BASALT KINK' },
    ],
  },
];

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

/** Build one sampled circuit: points, arc lengths, curvature, racing line, apexes, bounds. */
export function buildTrack(def) {
  const pts = def.points;
  const n = pts.length;
  const raw = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i + n - 1) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    for (let s = 0; s < SAMPLES_PER_SEGMENT; s += 1) {
      raw.push(catmullRom(p0, p1, p2, p3, s / SAMPLES_PER_SEGMENT));
    }
  }
  const count = raw.length;
  const cum = new Float64Array(count + 1);
  for (let i = 0; i < count; i += 1) {
    const a = raw[i];
    const b = raw[(i + 1) % count];
    cum[i + 1] = cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  const length = cum[count];
  const tangent = new Float64Array(count * 2);
  const normal = new Float64Array(count * 2);
  const curvature = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    const prev = raw[(i + count - 1) % count];
    const next = raw[(i + 1) % count];
    let tx = next[0] - prev[0];
    let ty = next[1] - prev[1];
    const m = Math.hypot(tx, ty) || 1;
    tx /= m; ty /= m;
    tangent[i * 2] = tx; tangent[i * 2 + 1] = ty;
    normal[i * 2] = -ty; normal[i * 2 + 1] = tx;
  }
  for (let i = 0; i < count; i += 1) {
    const a = (i + count - 6) % count;
    const b = (i + 6) % count;
    const cross = tangent[a * 2] * tangent[b * 2 + 1] - tangent[a * 2 + 1] * tangent[b * 2];
    const dot = tangent[a * 2] * tangent[b * 2] + tangent[a * 2 + 1] * tangent[b * 2 + 1];
    const angle = Math.atan2(cross, dot);
    const dist = Math.max(1, (cum[b] - cum[a] + length) % length || 1);
    curvature[i] = angle / dist;
  }
  // Racing line: drift toward the inside of the bend ahead, smoothed twice.
  const line = new Float64Array(count);
  for (let i = 0; i < count; i += 1) {
    let ahead = 0;
    for (let k = 0; k < 14; k += 1) ahead += curvature[(i + k * 2) % count];
    ahead /= 14;
    line[i] = Math.max(-34, Math.min(34, ahead * 5200));
  }
  for (let pass = 0; pass < 2; pass += 1) {
    const copy = Float64Array.from(line);
    for (let i = 0; i < count; i += 1) {
      let sum = 0;
      for (let k = -6; k <= 6; k += 1) sum += copy[(i + k + count) % count];
      line[i] = sum / 13;
    }
  }
  // Apexes: curvature peaks strong enough to reward a clean line through.
  const apexes = [];
  for (let i = 0; i < count; i += 1) {
    const c = Math.abs(curvature[i]);
    if (c < 0.0038) continue;
    let peak = true;
    for (let k = -25; k <= 25; k += 1) {
      if (Math.abs(curvature[(i + k + count) % count]) > c) { peak = false; break; }
    }
    if (!peak) continue;
    if (apexes.length && i - apexes[apexes.length - 1] < 60) continue;
    apexes.push(i);
  }
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  for (const [x, y] of raw) {
    if (x < minX) minX = x; if (y < minY) minY = y;
    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
  }
  const pad = 260;
  return {
    def, points: raw, count, cum, length, tangent, normal, curvature, line, apexes,
    km: (length / 1200).toFixed(1),
    bounds: { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad },
  };
}

/** Sample index nearest an arc distance (arc wraps). */
export function indexAtArc(track, arc) {
  const wrapped = ((arc % track.length) + track.length) % track.length;
  let lo = 0;
  let hi = track.count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < wrapped) lo = mid + 1; else hi = mid;
  }
  return lo % track.count;
}

/** Position, heading and racing-line offset at an arc distance plus lateral offset. */
export function pointAt(track, arc, lateral = 0) {
  const i = indexAtArc(track, arc);
  const [x, y] = track.points[i];
  const nx = track.normal[i * 2];
  const ny = track.normal[i * 2 + 1];
  return {
    x: x + nx * lateral,
    y: y + ny * lateral,
    heading: Math.atan2(track.tangent[i * 2 + 1], track.tangent[i * 2]),
    index: i,
    line: track.line[i],
  };
}

/**
 * Locate a car on the circuit: search a window around its last sample for the
 * nearest centreline point. Returns arc distance, signed lateral offset
 * (positive = left of travel) and the sample index.
 */
export function locateOnTrack(track, x, y, lastIndex) {
  const count = track.count;
  // Narrow window first: a car moves a few units per step, and a narrow
  // window stops a hairpin's far leg (close in space, far in arc) from
  // stealing the match and teleporting the car's progress.
  let best = lastIndex;
  let bestDist = Infinity;
  let bestK = 0;
  for (let k = -28; k <= 28; k += 1) {
    const i = (lastIndex + k + count) % count;
    const dx = x - track.points[i][0];
    const dy = y - track.points[i][1];
    const d = dx * dx + dy * dy;
    if (d < bestDist) { bestDist = d; best = i; bestK = k; }
  }
  if (Math.abs(bestK) >= 27) {
    // The car was shoved beyond the window: search wide, but charge each
    // candidate for its arc distance from the last known sample so the
    // match stays continuous instead of jumping legs.
    const spacing = track.length / count;
    let bestScore = Infinity;
    for (let i = 0; i < count; i += 2) {
      const dx = x - track.points[i][0];
      const dy = y - track.points[i][1];
      const arcGap = Math.min(Math.abs(i - lastIndex), count - Math.abs(i - lastIndex)) * spacing;
      const score = dx * dx + dy * dy + arcGap * arcGap * 0.6;
      if (score < bestScore) { bestScore = score; best = i; }
    }
  }
  const px = track.points[best][0];
  const py = track.points[best][1];
  const nx = track.normal[best * 2];
  const ny = track.normal[best * 2 + 1];
  const lateral = (x - px) * nx + (y - py) * ny;
  const along = (x - px) * track.tangent[best * 2] + (y - py) * track.tangent[best * 2 + 1];
  return { index: best, arc: track.cum[best] + along, lateral };
}

/** Strongest curvature magnitude within the next `distance` units of arc. */
export function curvatureAhead(track, index, distance) {
  let worst = 0;
  let travelled = 0;
  let i = index;
  while (travelled < distance) {
    const c = Math.abs(track.curvature[i]);
    if (c > worst) worst = c;
    const next = (i + 1) % track.count;
    travelled += (track.cum[next] - track.cum[i] + track.length) % track.length || 4;
    i = next;
  }
  return worst;
}

/** True when a lateral offset is on the asphalt. */
export function onRoad(lateral) {
  return Math.abs(lateral) <= ROAD_HALF_WIDTH;
}
