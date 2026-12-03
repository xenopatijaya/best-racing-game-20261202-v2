// World rendering: the circuit is painted once onto an offscreen canvas
// (asphalt, curbs, water, lava, trees, grandstands, signs), then each
// frame blits the camera window and draws skid marks recorded by the
// simulation, particles, headlight cones and the cars — large, layered
// and told apart by silhouette. A close camera keeps the cars big in
// frame and speed readable in a still: smoke, streaks, flames, slipstream.

import { CAMERA_BASE_WIDTH, ROAD_HALF_WIDTH, VIEW_HEIGHT, VIEW_WIDTH } from './config.js';
import { createRng } from './race.js';
import { pointAt } from './track.js';

const CAR_NUMBERS = { YOU: '7', VEX: '1', MIRA: '12', KODA: '23', JUNO: '4', RHEA: '9', TAJ: '31', SOL: '18', GHOST: 'G' };
export const CAR_SCALE = 1.42;

function trackPath(ctx, track, step = 2) {
  ctx.beginPath();
  for (let i = 0; i < track.count; i += step) {
    const [x, y] = track.points[i];
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function minDistToTrack(track, x, y) {
  let best = Infinity;
  for (let i = 0; i < track.count; i += 6) {
    const dx = x - track.points[i][0];
    const dy = y - track.points[i][1];
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** Lava features on the volcano circuit, in world coordinates. */
export function lavaFeatures(track) {
  const b = track.bounds;
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return [
    { x: cx - 60, y: cy + 130, rx: 300, ry: 190 },
    { x: 1985, y: 575, rx: 48, ry: 40 },
  ];
}

function paintScenery(ctx, track, rng) {
  const { bounds } = track;
  const theme = track.def.theme;
  const coast = theme === 'coast';
  const volcano = theme === 'volcano';
  const W = bounds.maxX - bounds.minX;
  const H = bounds.maxY - bounds.minY;
  // Ground.
  const ground = ctx.createLinearGradient(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY);
  if (coast) { ground.addColorStop(0, '#47975a'); ground.addColorStop(0.6, '#357a45'); ground.addColorStop(1, '#2a6338'); }
  else if (volcano) { ground.addColorStop(0, '#3a2f2c'); ground.addColorStop(0.55, '#2c2320'); ground.addColorStop(1, '#211a18'); }
  else { ground.addColorStop(0, '#c2ab72'); ground.addColorStop(1, '#9a8552'); }
  ctx.fillStyle = ground;
  ctx.fillRect(bounds.minX, bounds.minY, W, H);
  if (!volcano) {
    // Mow / dust bands running diagonally for texture at a glance.
    ctx.save();
    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#ffffff';
    ctx.translate((bounds.minX + bounds.maxX) / 2, (bounds.minY + bounds.maxY) / 2);
    ctx.rotate(0.35);
    for (let x = -W; x < W; x += 190) ctx.fillRect(x, -H, 95, H * 2);
    ctx.restore();
    // Darker rough patches.
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = coast ? '#173d22' : '#6e5a33';
    for (let i = 0; i < 130; i += 1) {
      const x = bounds.minX + rng() * W;
      const y = bounds.minY + rng() * H;
      ctx.beginPath();
      ctx.ellipse(x, y, 30 + rng() * 70, 16 + rng() * 34, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  } else {
    // Basalt slabs and glowing cracks.
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#120d0b';
    for (let i = 0; i < 160; i += 1) {
      const x = bounds.minX + rng() * W;
      const y = bounds.minY + rng() * H;
      ctx.beginPath();
      ctx.ellipse(x, y, 24 + rng() * 60, 12 + rng() * 26, rng() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    ctx.save();
    for (let i = 0; i < 46; i += 1) {
      let x = bounds.minX + rng() * W;
      let y = bounds.minY + rng() * H;
      ctx.strokeStyle = 'rgba(255,110,30,0.5)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      for (let s = 0; s < 5; s += 1) {
        x += (rng() - 0.5) * 90;
        y += (rng() - 0.5) * 90;
        ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
    ctx.restore();
    // Lava lakes with a hot core.
    for (const lake of lavaFeatures(track)) {
      const g = ctx.createRadialGradient(lake.x, lake.y, 8, lake.x, lake.y, lake.rx);
      g.addColorStop(0, '#ffe08a');
      g.addColorStop(0.35, '#ff9a2e');
      g.addColorStop(0.75, '#e64a12');
      g.addColorStop(1, '#8f2408');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(lake.x, lake.y, lake.rx, lake.ry, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,10,6,0.8)';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = '#ffd23f';
      ctx.lineWidth = 2.5;
      for (let i = 0; i < 12; i += 1) {
        const a = rng() * Math.PI * 2;
        const r = 0.25 + rng() * 0.6;
        ctx.beginPath();
        ctx.arc(lake.x + Math.cos(a) * lake.rx * r, lake.y + Math.sin(a) * lake.ry * r, 8 + rng() * 20, 0.2, 2.4);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
  if (coast) {
    // Sea along the east with a wavy shoreline, foam edge and a sand band.
    const shoreX = bounds.maxX - 430;
    const shoreAt = (y) => shoreX + Math.sin(y * 0.006) * 55;
    ctx.beginPath();
    ctx.moveTo(shoreAt(bounds.minY), bounds.minY);
    for (let y = bounds.minY; y <= bounds.maxY; y += 60) ctx.lineTo(shoreAt(y), y);
    ctx.lineTo(bounds.maxX, bounds.maxY);
    ctx.lineTo(bounds.maxX, bounds.minY);
    ctx.closePath();
    const sea = ctx.createLinearGradient(shoreX, 0, bounds.maxX, 0);
    sea.addColorStop(0, '#3ec6dd');
    sea.addColorStop(0.5, '#1f9dbd');
    sea.addColorStop(1, '#116a8a');
    ctx.fillStyle = sea;
    ctx.fill();
    // Wave arcs.
    ctx.save();
    ctx.globalAlpha = 0.4;
    ctx.strokeStyle = '#e8fbff';
    ctx.lineWidth = 4;
    for (let i = 0; i < 34; i += 1) {
      const wx = shoreX + 50 + rng() * 320;
      const wy = bounds.minY + rng() * H;
      ctx.beginPath();
      ctx.arc(wx, wy, 14 + rng() * 26, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();
    }
    ctx.restore();
    // Sand band, then a foam line right at the water's edge.
    ctx.strokeStyle = '#ecdca4';
    ctx.lineWidth = 30;
    ctx.beginPath();
    for (let y = bounds.minY; y <= bounds.maxY; y += 60) {
      if (y === bounds.minY) ctx.moveTo(shoreAt(y), y); else ctx.lineTo(shoreAt(y), y);
    }
    ctx.stroke();
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.setLineDash([16, 12]);
    ctx.beginPath();
    for (let y = bounds.minY; y <= bounds.maxY; y += 40) {
      const x = shoreAt(y) + 14;
      if (y === bounds.minY) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }
  // Speckle texture so big flat areas still read as ground.
  ctx.save();
  ctx.globalAlpha = 0.09;
  ctx.fillStyle = coast ? '#173d22' : volcano ? '#000000' : '#6e5a33';
  for (let i = 0; i < 1100; i += 1) {
    const x = bounds.minX + rng() * W;
    const y = bounds.minY + rng() * H;
    ctx.fillRect(x, y, 5 + rng() * 9, 3 + rng() * 5);
  }
  ctx.restore();
}

function paintRoad(ctx, track) {
  const theme = track.def.theme;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Runoff apron, then asphalt, then painted edges.
  trackPath(ctx, track);
  ctx.strokeStyle = theme === 'coast' ? '#cdbb8c' : theme === 'volcano' ? '#4a3b33' : '#8d7a52';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 + 86;
  ctx.stroke();
  // Tyre grooves worn into the runoff on the bends.
  ctx.save();
  ctx.globalAlpha = 0.16;
  ctx.strokeStyle = '#1c1c1e';
  ctx.lineWidth = 7;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < track.count; i += 3) {
      if (Math.abs(track.curvature[i]) < 0.0028) { pen = false; continue; }
      const px = track.points[i][0] + track.normal[i * 2] * side * (ROAD_HALF_WIDTH + 24);
      const py = track.points[i][1] + track.normal[i * 2 + 1] * side * (ROAD_HALF_WIDTH + 24);
      if (!pen) { ctx.moveTo(px, py); pen = true; } else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  ctx.restore();
  trackPath(ctx, track);
  ctx.strokeStyle = theme === 'volcano' ? '#2b2e33' : '#33373d';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2;
  ctx.stroke();
  trackPath(ctx, track);
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = ROAD_HALF_WIDTH * 2 - 14;
  ctx.stroke();
  // Curbs on the bends: alternating red and white blocks just outside the edge.
  for (let i = 0; i < track.count; i += 3) {
    if (Math.abs(track.curvature[i]) < 0.0022) continue;
    const [x, y] = track.points[i];
    const nx = track.normal[i * 2];
    const ny = track.normal[i * 2 + 1];
    const tx = track.tangent[i * 2];
    const ty = track.tangent[i * 2 + 1];
    for (const side of [-1, 1]) {
      const cx = x + nx * side * (ROAD_HALF_WIDTH + 7);
      const cy = y + ny * side * (ROAD_HALF_WIDTH + 7);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(ty, tx));
      ctx.fillStyle = (Math.floor(i / 3) % 2 === 0) ? '#d92b2b' : '#f4f6f8';
      ctx.fillRect(-9, -5, 18, 10);
      ctx.restore();
    }
  }
  // Edge lines and centre dashes.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 2) {
      const [x, y] = track.points[i];
      const px = x + track.normal[i * 2] * side * (ROAD_HALF_WIDTH - 3);
      const py = y + track.normal[i * 2 + 1] * side * (ROAD_HALF_WIDTH - 3);
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.strokeStyle = '#f4f6f8';
    ctx.lineWidth = 4;
    ctx.stroke();
  }
  ctx.save();
  ctx.setLineDash([26, 30]);
  trackPath(ctx, track);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();
  // Start / finish checker band, full road width, plus road paint that
  // reads upright for a driver heading down the main straight.
  const start = pointAt(track, 0, 0);
  ctx.save();
  ctx.translate(start.x, start.y);
  ctx.rotate(start.heading);
  const cell = 15;
  for (let r = 0; r < 3; r += 1) {
    for (let c = 0; c < 8; c += 1) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#101216' : '#f8f9fa';
      ctx.fillRect(-cell + r * cell, -ROAD_HALF_WIDTH + c * cell, cell, cell);
    }
  }
  ctx.fillStyle = 'rgba(248,249,250,0.92)';
  ctx.font = '900 25px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START · FINISH', 86, 0);
  ctx.restore();
}

function paintFurniture(ctx, track, rng) {
  const theme = track.def.theme;
  const coast = theme === 'coast';
  const volcano = theme === 'volcano';
  const lakes = volcano ? lavaFeatures(track) : [];
  // Trees / palms / rocks kept clear of the road, runoff and lava.
  let placed = 0;
  let guard = 0;
  while (placed < 150 && guard < 2600) {
    guard += 1;
    const x = track.bounds.minX + rng() * (track.bounds.maxX - track.bounds.minX);
    const y = track.bounds.minY + rng() * (track.bounds.maxY - track.bounds.minY);
    if (minDistToTrack(track, x, y) < ROAD_HALF_WIDTH + 80) continue;
    if (coast && x > track.bounds.maxX - 470) continue;
    if (lakes.some((l) => Math.hypot((x - l.x) / (l.rx + 40), (y - l.y) / (l.ry + 40)) < 1)) continue;
    placed += 1;
    ctx.save();
    ctx.translate(x, y);
    // Sunset throws long shadows on the coast; dusk keeps them short.
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    if (coast) ctx.ellipse(16, 8, 24, 10, 0.25, 0, Math.PI * 2);
    else ctx.ellipse(5, 7, 17, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    if (!coast && (volcano || rng() < 0.55)) {
      // Rock cluster: three overlapping boulders with lit tops.
      for (let k = 0; k < 3; k += 1) {
        const ox = (rng() - 0.5) * 22;
        const oy = (rng() - 0.5) * 16;
        const r = 10 + rng() * 15;
        ctx.fillStyle = volcano ? '#55463e' : '#7d7466';
        ctx.beginPath();
        for (let s = 0; s < 6; s += 1) {
          const a = (s / 6) * Math.PI * 2;
          const rr = r * (0.7 + rng() * 0.5);
          if (s === 0) ctx.moveTo(ox + Math.cos(a) * rr, oy + Math.sin(a) * rr);
          else ctx.lineTo(ox + Math.cos(a) * rr, oy + Math.sin(a) * rr);
        }
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = volcano ? 'rgba(255,150,80,0.22)' : 'rgba(255,255,255,0.18)';
        ctx.beginPath(); ctx.ellipse(ox - 3, oy - 4, r * 0.45, r * 0.3, -0.5, 0, Math.PI * 2); ctx.fill();
      }
    } else if (coast && rng() < 0.4) {
      ctx.strokeStyle = '#7a5230';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(0, 8); ctx.quadraticCurveTo(4, -4, 9, -12); ctx.stroke();
      ctx.strokeStyle = '#2f9e44';
      ctx.lineWidth = 4;
      for (let k = 0; k < 6; k += 1) {
        const a = (k / 6) * Math.PI * 2 + rng() * 0.4;
        ctx.beginPath();
        ctx.moveTo(9, -12);
        ctx.quadraticCurveTo(9 + Math.cos(a) * 14, -12 + Math.sin(a) * 8 - 4, 9 + Math.cos(a) * 24, -12 + Math.sin(a) * 13 + 4);
        ctx.stroke();
      }
    } else {
      // Layered canopy: dark base, mid blobs, one lit top.
      ctx.fillStyle = '#5a3d22';
      ctx.fillRect(-2, 2, 4, 8);
      const greens = coast ? ['#23703a', '#2f9e44', '#37b24d', '#51cf66'] : ['#415c2c', '#5c7a3a', '#6b8a44', '#82a356'];
      for (let k = 0; k < 5; k += 1) {
        ctx.fillStyle = greens[k % greens.length];
        ctx.beginPath();
        ctx.arc((rng() - 0.5) * 16, (rng() - 0.5) * 16, 9 + rng() * 9, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgba(255,240,180,0.28)';
      ctx.beginPath(); ctx.arc(-5, -6, 6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // Tyre stacks on corner outsides.
  for (let i = 0; i < track.count; i += 9) {
    if (Math.abs(track.curvature[i]) < 0.004) continue;
    const side = track.curvature[i] > 0 ? -1 : 1;
    const [x, y] = track.points[i];
    const cx = x + track.normal[i * 2] * side * (ROAD_HALF_WIDTH + 52);
    const cy = y + track.normal[i * 2 + 1] * side * (ROAD_HALF_WIDTH + 52);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(3, 4, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
    for (let s = 0; s < 3; s += 1) {
      ctx.fillStyle = s === 1 ? '#e9ecef' : '#212529';
      ctx.beginPath(); ctx.arc(0, -s * 5, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#495057';
      ctx.beginPath(); ctx.arc(0, -s * 5, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  // Floodlight poles around the volcano rim (glow is drawn live).
  if (volcano) {
    for (let i = 0; i < track.count; i += 140) {
      const [x, y] = track.points[i];
      const side = (i / 140) % 2 === 0 ? 1 : -1;
      const cx = x + track.normal[i * 2] * side * (ROAD_HALF_WIDTH + 34);
      const cy = y + track.normal[i * 2 + 1] * side * (ROAD_HALF_WIDTH + 34);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath(); ctx.ellipse(3, 4, 8, 5, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#14181f';
      ctx.fillRect(-2, -2, 4, 4);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath(); ctx.arc(0, 0, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }
  // Grandstand with a roof and structured crowd rows, outside the start straight.
  const stand = pointAt(track, -170, 205);
  ctx.save();
  ctx.translate(stand.x, stand.y);
  ctx.rotate(stand.heading);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(-154, -30, 308, 76);
  ctx.fillStyle = '#2b3138';
  ctx.fillRect(-150, -36, 300, 70);
  ctx.fillStyle = '#495057';
  ctx.fillRect(-150, -36, 300, 12);
  const crowd = ['#ffd23f', '#e63b2e', '#4dabf7', '#f8f9fa', '#ff922b', '#63e6be'];
  for (let row = 0; row < 5; row += 1) {
    for (let seat = 0; seat < 46; seat += 1) {
      if (seat % 12 === 6) continue; // aisles
      ctx.fillStyle = crowd[Math.floor(rng() * crowd.length)];
      ctx.fillRect(-142 + seat * 6.2, -18 + row * 10, 4.4, 5);
    }
  }
  ctx.fillStyle = '#f8f9fa';
  ctx.font = '900 18px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(track.def.name, 0, -46);
  ctx.restore();
  // Pit building: roof, window strip, four garage doors.
  const pit = pointAt(track, 130, 150);
  ctx.save();
  ctx.translate(pit.x, pit.y);
  ctx.rotate(pit.heading);
  ctx.fillStyle = 'rgba(0,0,0,0.3)';
  ctx.fillRect(-112, -22, 228, 56);
  ctx.fillStyle = '#e9ecef';
  ctx.fillRect(-110, -26, 220, 52);
  ctx.fillStyle = '#212529';
  ctx.fillRect(-110, -26, 220, 9);
  ctx.fillStyle = '#74c0fc';
  for (let i = 0; i < 10; i += 1) ctx.fillRect(-100 + i * 21, -12, 13, 8);
  ctx.fillStyle = '#343a40';
  for (let i = 0; i < 4; i += 1) ctx.fillRect(-96 + i * 52, 4, 36, 18);
  ctx.restore();
  // Corner name boards.
  for (const corner of track.def.corners) {
    const p = pointAt(track, corner.at * track.length, ROAD_HALF_WIDTH + 100);
    ctx.save();
    ctx.translate(p.x, p.y);
    // Keep board text readable from the camera: flip boards on
    // leftward headings instead of showing them upside down.
    ctx.rotate(Math.cos(p.heading) < 0 ? p.heading + Math.PI : p.heading);
    ctx.fillStyle = '#14181f';
    ctx.fillRect(-66, -16, 132, 32);
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 2;
    ctx.strokeRect(-66, -16, 132, 32);
    ctx.fillStyle = '#ffd23f';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(corner.label, 0, 1);
    ctx.restore();
  }
  // Start gantry: posts, a truss across the road and a name banner that
  // reads along the truss; the lights are drawn live over it.
  const g = pointAt(track, 0, 0);
  ctx.save();
  ctx.translate(g.x, g.y);
  ctx.rotate(g.heading);
  ctx.fillStyle = '#14181f';
  ctx.fillRect(-7, -ROAD_HALF_WIDTH - 30, 14, 20);
  ctx.fillRect(-7, ROAD_HALF_WIDTH + 10, 14, 20);
  ctx.fillRect(-11, -ROAD_HALF_WIDTH - 30, 22, (ROAD_HALF_WIDTH + 30) * 2);
  ctx.fillStyle = '#ffd23f';
  ctx.fillRect(-11, -ROAD_HALF_WIDTH - 30, 22, 5);
  ctx.fillRect(-11, ROAD_HALF_WIDTH + 25, 22, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 19px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.fillText(track.def.name, 0, 1);
  ctx.restore();
  ctx.restore();
}

function drawWheel(ctx, x, y, steerAngle, big) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(steerAngle);
  const w = big ? 12 : 10;
  const l = big ? 16 : 13;
  ctx.fillStyle = '#101216';
  ctx.beginPath(); ctx.roundRect(-l / 2, -w / 2, l, w, 3); ctx.fill();
  ctx.fillStyle = '#2b2f36';
  ctx.fillRect(-l / 2 + 2, -w / 2 + 2, l - 4, 3);
  ctx.fillStyle = '#ced4da';
  ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Draw one car top-down, facing +x, at unit scale (caller scales). */
export function drawCarShape(ctx, car) {
  const { body, trim, dark, kind } = car;
  // Soft drop shadow, offset down-right.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(4, 6, 23, 13, 0, 0, Math.PI * 2); ctx.fill();
  const steerAngle = (car.steerVis ?? 0) * 0.45;
  if (kind === 'formula') {
    drawWheel(ctx, 14, -14, steerAngle, true);
    drawWheel(ctx, 14, 14, steerAngle, true);
    drawWheel(ctx, -15, -14, 0, true);
    drawWheel(ctx, -15, 14, 0, true);
    // Front wing, nose, sidepods, airbox, rear wing.
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.roundRect(20, -12, 6, 24, 2); ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(24, -12, 2, 24);
    const grad = ctx.createLinearGradient(0, -8, 0, 8);
    grad.addColorStop(0, body); grad.addColorStop(0.5, body); grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(24, 0); ctx.lineTo(10, -4); ctx.lineTo(-4, -6.5); ctx.lineTo(-17, -8);
    ctx.lineTo(-17, 8); ctx.lineTo(-4, 6.5); ctx.lineTo(10, 4);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(2, -3.5, 18, 2.2);
    ctx.fillStyle = trim;
    ctx.fillRect(6, -1.8, 16, 3.6);
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.roundRect(-8, -9, 10, 4, 2); ctx.fill();
    ctx.beginPath(); ctx.roundRect(-8, 5, 10, 4, 2); ctx.fill();
    ctx.fillStyle = '#0d1117';
    ctx.beginPath(); ctx.ellipse(-1, 0, 7.5, 4.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = trim;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(-1, 0, 5.8, -0.9, 0.9); ctx.stroke();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.roundRect(-21, -13, 5, 26, 2); ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(-21, -13, 2, 26);
  } else if (kind === 'prototype') {
    drawWheel(ctx, 13, -13, steerAngle, true);
    drawWheel(ctx, 13, 13, steerAngle, true);
    drawWheel(ctx, -14, -13.5, 0, true);
    drawWheel(ctx, -14, 13.5, 0, true);
    // Low wide wedge: narrow nose, fat rear haunches, dorsal fin, big wing.
    const grad = ctx.createLinearGradient(0, -13, 0, 13);
    grad.addColorStop(0, body); grad.addColorStop(0.55, body); grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(23, 0);
    ctx.quadraticCurveTo(20, -7, 10, -9);
    ctx.lineTo(-8, -13);
    ctx.quadraticCurveTo(-19, -13, -20, -6);
    ctx.lineTo(-20, 6);
    ctx.quadraticCurveTo(-19, 13, -8, 13);
    ctx.lineTo(10, 9);
    ctx.quadraticCurveTo(20, 7, 23, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    // Orca white belly panel + cyan spine stripe.
    ctx.fillStyle = '#f8f9fa';
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.quadraticCurveTo(16, -4.5, 6, -5.5);
    ctx.lineTo(-6, -5.5);
    ctx.lineTo(-6, 5.5);
    ctx.lineTo(6, 5.5);
    ctx.quadraticCurveTo(16, 4.5, 22, 0);
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(-14, -1.6, 34, 3.2);
    // Canopy teardrop with glass highlight.
    ctx.fillStyle = '#0d1117';
    ctx.beginPath(); ctx.ellipse(1, 0, 8.5, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(160,230,255,0.75)';
    ctx.beginPath(); ctx.ellipse(4, -1.8, 4, 2.2, -0.4, 0, Math.PI * 2); ctx.fill();
    // Dorsal fin + rear wing on struts.
    ctx.fillStyle = dark;
    ctx.fillRect(-15, -1.2, 9, 2.4);
    ctx.fillRect(-19, -7, 2.5, 4);
    ctx.fillRect(-19, 3, 2.5, 4);
    ctx.fillStyle = trim;
    ctx.beginPath(); ctx.roundRect(-22, -14, 4.5, 28, 2); ctx.fill();
    ctx.fillStyle = '#ffe066';
    ctx.beginPath(); ctx.arc(19, -5.5, 2, 0, Math.PI * 2); ctx.arc(19, 5.5, 2, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'rally') {
    drawWheel(ctx, 12, -11.5, steerAngle, false);
    drawWheel(ctx, 12, 11.5, steerAngle, false);
    drawWheel(ctx, -12, -11.5, 0, false);
    drawWheel(ctx, -12, 11.5, 0, false);
    const grad = ctx.createLinearGradient(0, -11, 0, 11);
    grad.addColorStop(0, body); grad.addColorStop(0.55, body); grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(-19, -11, 38, 22, 6);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.fillRect(-16, -9, 30, 3);
    ctx.fillStyle = trim;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(-19, -11, 38, 22, 6); ctx.clip();
    ctx.rotate(0.5);
    ctx.fillRect(-26, -4, 52, 8);
    ctx.restore();
    // Roof scoop, glasshouse, mud flaps, light pod.
    ctx.fillStyle = '#16202b';
    ctx.beginPath(); ctx.roundRect(-7, -8, 15, 16, 4); ctx.fill();
    ctx.fillStyle = 'rgba(190,235,255,0.7)';
    ctx.beginPath(); ctx.roundRect(2, -6, 5, 12, 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.fillRect(-3, -3, 6, 6);
    ctx.fillRect(-20, -13, 3, 26);
    ctx.fillStyle = '#ffe066';
    ctx.beginPath(); ctx.roundRect(16, -8, 3.5, 16, 1.5); ctx.fill();
    ctx.fillStyle = '#fff3bf';
    ctx.beginPath(); ctx.arc(18, -4, 1.8, 0, Math.PI * 2); ctx.arc(18, 4, 1.8, 0, Math.PI * 2); ctx.fill();
  } else {
    // GT coupe: long bonnet, cabin, haunches, ducktail wing.
    drawWheel(ctx, 12, -11, steerAngle, false);
    drawWheel(ctx, 12, 11, steerAngle, false);
    drawWheel(ctx, -12, -11, 0, false);
    drawWheel(ctx, -12, 11, 0, false);
    const grad = ctx.createLinearGradient(0, -11, 0, 11);
    grad.addColorStop(0, body); grad.addColorStop(0.55, body); grad.addColorStop(1, dark);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(21, 0);
    ctx.quadraticCurveTo(20, -8, 11, -10.5);
    ctx.lineTo(-13, -10.5);
    ctx.quadraticCurveTo(-19, -8, -19, 0);
    ctx.quadraticCurveTo(-19, 8, -13, 10.5);
    ctx.lineTo(11, 10.5);
    ctx.quadraticCurveTo(20, 8, 21, 0);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.32)';
    ctx.beginPath();
    ctx.moveTo(18, -3);
    ctx.quadraticCurveTo(14, -8, 6, -9);
    ctx.lineTo(-10, -9);
    ctx.lineTo(-10, -5.5);
    ctx.lineTo(8, -5.5);
    ctx.quadraticCurveTo(15, -5, 18, -3);
    ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(-16, -2.4, 33, 4.8);
    ctx.fillStyle = '#16202b';
    ctx.beginPath(); ctx.ellipse(0, 0, 9.5, 6.6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(190,235,255,0.75)';
    ctx.beginPath(); ctx.ellipse(3.5, -2, 4.2, 2.4, -0.4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = dark;
    ctx.beginPath(); ctx.roundRect(-21, -12.5, 4, 25, 2); ctx.fill();
    ctx.fillStyle = trim;
    ctx.fillRect(-21, -12.5, 1.8, 25);
    ctx.fillStyle = '#ffe066';
    ctx.beginPath(); ctx.arc(17.5, -6, 2.3, 0, Math.PI * 2); ctx.arc(17.5, 6, 2.3, 0, Math.PI * 2); ctx.fill();
  }
  // Number roundel.
  const nx = kind === 'formula' ? 5 : -11.5;
  ctx.fillStyle = '#f8f9fa';
  ctx.beginPath(); ctx.arc(nx, 0, 5.8, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(20,24,31,0.6)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#14181f';
  ctx.font = '900 7.5px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(CAR_NUMBERS[car.name] || '0', nx, 0.5);
}

/** Create the renderer bound to the game canvas. */
export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let staticLayer = null;
  let track = null;

  function setTrack(nextTrack, seed) {
    track = nextTrack;
    const { bounds } = track;
    const w = Math.ceil(bounds.maxX - bounds.minX);
    const h = Math.ceil(bounds.maxY - bounds.minY);
    staticLayer = document.createElement('canvas');
    staticLayer.width = w;
    staticLayer.height = h;
    const sctx = staticLayer.getContext('2d');
    sctx.translate(-bounds.minX, -bounds.minY);
    const rng = createRng(seed);
    paintScenery(sctx, track, rng);
    paintRoad(sctx, track);
    paintFurniture(sctx, track, rng);
  }

  function resetSkids() {
    // Skid marks live in the race state now; a fresh race starts clean.
  }

  function raceCamera(state) {
    const player = state.player;
    const speedRatio = Math.min(1, Math.abs(player.forwardSpeed) / 340);
    const width = CAMERA_BASE_WIDTH * (1 + speedRatio * 0.14 + (player.boosting ? 0.05 : 0));
    const scale = VIEW_WIDTH / width;
    let cx = player.x + player.vx * 0.3;
    let cy = player.y + player.vy * 0.3;
    const viewW = VIEW_WIDTH / scale;
    const viewH = VIEW_HEIGHT / scale;
    const b = track.bounds;
    cx = Math.max(b.minX + viewW / 2 - 90, Math.min(b.maxX - viewW / 2 + 90, cx));
    cy = Math.max(b.minY + viewH / 2 - 90, Math.min(b.maxY - viewH / 2 + 90, cy));
    if (state.shake > 0) {
      cx += Math.sin(state.time * 91) * state.shake * 7;
      cy += Math.cos(state.time * 113) * state.shake * 7;
    }
    return { cx, cy, scale };
  }

  function overviewCamera() {
    const b = track.bounds;
    const scale = Math.min(VIEW_WIDTH / (b.maxX - b.minX), VIEW_HEIGHT / (b.maxY - b.minY)) * 0.99;
    return { cx: (b.minX + b.maxX) / 2, cy: (b.minY + b.maxY) / 2, scale };
  }

  function blitWorld(camera) {
    const b = track.bounds;
    ctx.save();
    ctx.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
    ctx.scale(camera.scale, camera.scale);
    ctx.translate(-camera.cx, -camera.cy);
    ctx.drawImage(staticLayer, b.minX, b.minY);
  }

  function drawSkids(state) {
    ctx.save();
    ctx.fillStyle = 'rgba(16,16,19,0.5)';
    for (const s of state.skids) {
      const fx = Math.cos(s.heading);
      const fy = Math.sin(s.heading);
      const rx = -fy;
      const ry = fx;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(s.x + rx * side * 13, s.y + ry * side * 13, 7.5, 4.2, s.heading, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      const t = p.life / p.maxLife;
      if (p.kind === 'smoke') {
        // Big soft puffs: a pale core inside a wider haze.
        ctx.fillStyle = `rgba(226,232,238,${0.34 * t})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (2.1 - t), 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = `rgba(245,248,250,${0.4 * t})`;
        ctx.beginPath(); ctx.arc(p.x - 3, p.y - 3, p.size * (1.3 - t * 0.5), 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'dust') {
        ctx.fillStyle = `rgba(198,170,112,${0.45 * t})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1.7 - t), 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = `rgba(255,209,63,${t})`;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03); ctx.stroke();
      } else if (p.kind === 'flame') {
        // Nitro flame: orange core, cyan sheath, soft glow.
        const ang = Math.atan2(p.vy, p.vx);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(ang);
        ctx.fillStyle = `rgba(64,200,255,${0.35 * t})`;
        ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.9 * t + 4, p.size * 0.95 * t + 2, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = t > 0.45 ? `rgba(255,146,43,${0.9 * t})` : `rgba(64,200,255,${0.85 * t})`;
        ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.25 * t + 2, p.size * 0.55 * t + 1.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    }
  }

  function drawSlipstream(state) {
    ctx.save();
    ctx.strokeStyle = 'rgba(165,232,255,0.75)';
    ctx.lineWidth = 2.4;
    for (const car of state.cars) {
      if (!car.drafting) continue;
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      const rx = -fy;
      const ry = fx;
      for (const side of [-1, 1]) {
        for (let i = 0; i < 3; i += 1) {
          const back = 30 + i * 16 + ((state.time * 260 + i * 7) % 12);
          const ox = rx * side * (10 + i * 3);
          const oy = ry * side * (10 + i * 3);
          ctx.beginPath();
          ctx.moveTo(car.x - fx * back + ox, car.y - fy * back + oy);
          ctx.lineTo(car.x - fx * (back + 18) + ox, car.y - fy * (back + 18) + oy);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  function drawHeadlights(state) {
    if (track.def.theme !== 'volcano') return;
    ctx.save();
    for (const car of state.cars) {
      const fx = Math.cos(car.heading);
      const fy = Math.sin(car.heading);
      const rx = -fy;
      const ry = fx;
      const g = ctx.createRadialGradient(car.x, car.y, 10, car.x + fx * 160, car.y + fy * 160, 165);
      g.addColorStop(0, 'rgba(255,240,180,0.55)');
      g.addColorStop(0.5, 'rgba(255,236,170,0.28)');
      g.addColorStop(1, 'rgba(255,236,170,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(car.x + fx * 24, car.y + fy * 24);
      ctx.lineTo(car.x + fx * 185 + rx * 56, car.y + fy * 185 + ry * 56);
      ctx.lineTo(car.x + fx * 185 - rx * 56, car.y + fy * 185 - ry * 56);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,246,200,0.8)';
      ctx.beginPath();
      ctx.ellipse(car.x + fx * 30, car.y + fy * 30, 16, 9, car.heading, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawGhost(state) {
    if (!state.ghostCar) return;
    const g = state.ghostCar;
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.translate(g.x, g.y);
    ctx.rotate(g.heading);
    ctx.scale(CAR_SCALE, CAR_SCALE);
    drawCarShape(ctx, g);
    ctx.restore();
  }

  function drawCars(state, showNames) {
    const order = [...state.cars].sort((a, b) => a.y - b.y);
    for (const car of order) {
      const slip = Math.atan2(car.vy, car.vx) - car.heading;
      ctx.save();
      ctx.translate(car.x, car.y);
      ctx.rotate(car.heading);
      // Body roll: a slight skew as the car slides, so drift reads in a still.
      ctx.transform(1, Math.max(-0.16, Math.min(0.16, slip * 0.14)), 0, 1, 0, 0);
      ctx.scale(CAR_SCALE, CAR_SCALE);
      drawCarShape(ctx, car);
      ctx.restore();
      if (showNames) {
        ctx.font = '900 13px Arial, sans-serif';
        ctx.textAlign = 'center';
        const label = car.isPlayer ? 'YOU' : car.name;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(10,12,16,0.8)';
        ctx.strokeText(label, car.x, car.y - 38);
        ctx.fillStyle = car.isPlayer ? '#ffd23f' : '#f8f9fa';
        ctx.fillText(label, car.x, car.y - 38);
      }
      if (car.isPlayer) {
        const bob = Math.sin(state.time * 6) * 2.5;
        ctx.fillStyle = '#ffd23f';
        ctx.strokeStyle = 'rgba(20,24,31,0.7)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(car.x - 10, car.y - 56 + bob);
        ctx.lineTo(car.x + 10, car.y - 56 + bob);
        ctx.lineTo(car.x, car.y - 44 + bob);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }
  }

  function drawGantryLights(state) {
    if (state.phase !== 'countdown') return;
    const g = pointAt(track, 0, 0);
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.heading);
    for (let i = 0; i < 3; i += 1) {
      ctx.fillStyle = i < state.lights ? '#e63b2e' : '#3a3f47';
      ctx.beginPath();
      ctx.arc(26, -36 + i * 36, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#14181f';
      ctx.lineWidth = 2;
      ctx.stroke();
      if (i < state.lights) {
        ctx.fillStyle = 'rgba(255,120,100,0.35)';
        ctx.beginPath(); ctx.arc(26, -36 + i * 36, 19, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawAmbient(state, camera) {
    const theme = track.def.theme;
    const b = track.bounds;
    if (theme === 'volcano') {
      // Lava shimmer: pulsing glow over each lake.
      ctx.save();
      for (const lake of lavaFeatures(track)) {
        const pulse = 0.16 + Math.sin(state.time * 2.2 + lake.x * 0.01) * 0.05;
        const g = ctx.createRadialGradient(lake.x, lake.y, 6, lake.x, lake.y, lake.rx * 1.5);
        g.addColorStop(0, `rgba(255,140,40,${pulse})`);
        g.addColorStop(1, 'rgba(255,140,40,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(lake.x, lake.y, lake.rx * 1.5, lake.ry * 1.5, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Drifting ash.
      ctx.fillStyle = 'rgba(220,215,205,0.5)';
      const spanX = b.maxX - b.minX;
      const spanY = b.maxY - b.minY;
      for (let i = 0; i < 46; i += 1) {
        const x = b.minX + ((i * 373 + state.time * (18 + (i % 5) * 6)) % spanX);
        const y = b.minY + ((i * 521 + state.time * (9 + (i % 3) * 4)) % spanY);
        ctx.fillRect(x, y, 2.4, 2.4);
      }
      ctx.restore();
    } else {
      // Cloud shadows drifting over the circuit.
      ctx.save();
      ctx.fillStyle = 'rgba(10,20,14,0.1)';
      const spanX = b.maxX - b.minX + 600;
      for (let i = 0; i < 4; i += 1) {
        const x = b.minX - 300 + ((i * 977 + state.time * 14) % spanX);
        const y = b.minY + 200 + i * 330;
        ctx.beginPath();
        ctx.ellipse(x, y, 190, 74, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    void camera;
  }

  function drawGrade(state) {
    const theme = track.def.theme;
    ctx.save();
    if (theme === 'coast') {
      // Sunset grade: warm wash from the west, soft vignette.
      const g = ctx.createLinearGradient(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      g.addColorStop(0, 'rgba(255,150,60,0.13)');
      g.addColorStop(0.55, 'rgba(255,120,50,0.05)');
      g.addColorStop(1, 'rgba(80,40,90,0.1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    } else if (theme === 'volcano') {
      const g = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
      g.addColorStop(0, 'rgba(70,30,110,0.2)');
      g.addColorStop(0.6, 'rgba(120,40,60,0.08)');
      g.addColorStop(1, 'rgba(255,110,40,0.12)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    }
    const v = ctx.createRadialGradient(VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.42, VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.95);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,0.22)');
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    ctx.restore();
    void state;
  }

  function drawSpeedStreaks(state) {
    const speedRatio = Math.abs(state.player.forwardSpeed) / 360;
    if (speedRatio < 0.48 || state.phase !== 'race') return;
    ctx.save();
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.5, (speedRatio - 0.48) * 0.8)})`;
    ctx.lineWidth = 2.4;
    const t = state.time * 1100;
    for (let i = 0; i < 18; i += 1) {
      const y = ((i * 173 + t * (1 + (i % 3) * 0.45)) % VIEW_HEIGHT);
      const x = (i % 2 === 0) ? 6 + (i * 37) % 110 : VIEW_WIDTH - 116 + (i * 41) % 110;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 40 + speedRatio * 44);
      ctx.stroke();
    }
    ctx.restore();
  }

  return {
    setTrack,
    resetSkids,
    /** Full race frame: camera follows the player. */
    drawRace(state) {
      const camera = raceCamera(state);
      ctx.fillStyle = track.def.theme === 'volcano' ? '#17110f' : '#1d2b1f';
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      blitWorld(camera);
      drawSkids(state);
      drawAmbient(state, camera);
      drawGantryLights(state);
      drawHeadlights(state);
      drawSlipstream(state);
      drawParticles(state);
      drawGhost(state);
      drawCars(state, true);
      ctx.restore();
      drawGrade(state);
      drawSpeedStreaks(state);
      return camera;
    },
    /** Whole-circuit frame for the title attract mode. */
    drawOverview(state) {
      const camera = overviewCamera();
      ctx.fillStyle = track.def.theme === 'volcano' ? '#17110f' : '#1d2b1f';
      ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
      blitWorld(camera);
      drawAmbient(state, camera);
      drawParticles(state);
      drawCars(state, false);
      ctx.restore();
      drawGrade(state);
      return camera;
    },
    /** Miniature circuit map with live dots, sectors and start marker. */
    drawMinimap(state, x, y, w, h) {
      const b = track.bounds;
      const scale = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
      const ox = x + (w - (b.maxX - b.minX) * scale) / 2;
      const oy = y + (h - (b.maxY - b.minY) * scale) / 2;
      const map = (wx, wy) => [ox + (wx - b.minX) * scale, oy + (wy - b.minY) * scale];
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < track.count; i += 4) {
        const [mx, my] = map(track.points[i][0], track.points[i][1]);
        if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      }
      ctx.closePath();
      ctx.strokeStyle = '#f8f9fa';
      ctx.lineWidth = 8;
      ctx.stroke();
      ctx.strokeStyle = '#343a40';
      ctx.lineWidth = 5;
      ctx.stroke();
      // Sector dots at 1/3 and 2/3 of the lap.
      for (const frac of [1 / 3, 2 / 3]) {
        const p = pointAt(track, frac * track.length, 0);
        const [mx, my] = map(p.x, p.y);
        ctx.fillStyle = '#74c0fc';
        ctx.beginPath(); ctx.arc(mx, my, 3.4, 0, Math.PI * 2); ctx.fill();
      }
      const [sx, sy] = map(track.points[0][0], track.points[0][1]);
      ctx.fillStyle = '#ffd23f';
      ctx.fillRect(sx - 3.5, sy - 3.5, 7, 7);
      ctx.strokeStyle = '#14181f';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx - 3.5, sy - 3.5, 7, 7);
      for (const car of state.cars) {
        const [mx, my] = map(car.x, car.y);
        ctx.fillStyle = car.body;
        ctx.beginPath(); ctx.arc(mx, my, car.isPlayer ? 5 : 3.4, 0, Math.PI * 2); ctx.fill();
        if (car.isPlayer) {
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      ctx.restore();
    },
    /** Static miniature of a circuit for the menu track cards. */
    drawTrackCard(trackDef, built, x, y, w, h) {
      const b = built.bounds;
      const scale = Math.min(w / (b.maxX - b.minX), h / (b.maxY - b.minY));
      const ox = x + (w - (b.maxX - b.minX) * scale) / 2;
      const oy = y + (h - (b.maxY - b.minY) * scale) / 2;
      const themeColor = trackDef.theme === 'volcano' ? '#ff922b' : trackDef.theme === 'quarry' ? '#e9c46a' : '#ffd23f';
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < built.count; i += 4) {
        const mx = ox + (built.points[i][0] - b.minX) * scale;
        const my = oy + (built.points[i][1] - b.minY) * scale;
        if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      }
      ctx.closePath();
      ctx.strokeStyle = '#f8f9fa';
      ctx.lineWidth = 7;
      ctx.stroke();
      ctx.strokeStyle = themeColor;
      ctx.lineWidth = 3.5;
      ctx.stroke();
      const sx = ox + (built.points[0][0] - b.minX) * scale;
      const sy = oy + (built.points[0][1] - b.minY) * scale;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(sx - 3, sy - 3, 6, 6);
      ctx.restore();
      return trackDef;
    },
  };
}
