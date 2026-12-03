// Screens and HUD: the title menu (four cars, three circuits, modes,
// difficulty and lap count at a glance), the race instruments (position,
// lap, clocks, arc speedometer with gear, nitro, drift score, position
// tower with intervals, minimap, score popups), the countdown, pause,
// the podium results screen and the championship standings. Everything
// sits in the corners so the road stays clear, with numbers big enough
// to read at contact-sheet size.

import { CHAMP_POINTS, DIFFICULTIES, MODES, PLAYER_CARS, formatDelta, formatGap, formatTime, gearFor, rpmFor, speedToKmh } from './config.js';
import { TRACK_DEFS } from './track.js';
import { createRng, playerGaps } from './race.js';
import { drawCarShape } from './render.js';

const ACCENT = '#ffd23f';
const PANEL = 'rgba(10,14,20,0.62)';
const PANEL_EDGE = 'rgba(255,255,255,0.22)';

function panel(ctx, x, y, w, h, radius = 14) {
  ctx.save();
  ctx.fillStyle = PANEL;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
  ctx.strokeStyle = PANEL_EDGE;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function text(ctx, value, x, y, size, color = '#f8f9fa', align = 'left', weight = 800) {
  ctx.save();
  ctx.font = `${weight} ${size}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
  ctx.restore();
}

function button(ctx, rect, label, hot, fontSize = 20) {
  ctx.save();
  ctx.fillStyle = hot ? ACCENT : 'rgba(255,255,255,0.12)';
  ctx.beginPath();
  ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10);
  ctx.fill();
  ctx.strokeStyle = hot ? '#fff3bf' : PANEL_EDGE;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = `900 ${fontSize}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = hot ? '#14181f' : '#f8f9fa';
  ctx.fillText(label, rect.x + rect.w / 2, rect.y + rect.h / 2 + 1);
  ctx.restore();
}

/** Clickable rectangles on the title screen. */
export function titleButtons() {
  return {
    cars: [0, 1, 2, 3].map((i) => ({ id: `car${i}`, x: 52 + (i % 2) * 294, y: 182 + Math.floor(i / 2) * 172, w: 282, h: 160 })),
    tracks: [0, 1, 2].map((i) => ({ id: `track${i}`, x: 668, y: 180 + i * 118, w: 560, h: 110 })),
    modes: [0, 1, 2].map((i) => ({ id: `mode${i}`, x: 52 + i * 178, y: 580, w: 168, h: 40 })),
    diffs: [0, 1, 2].map((i) => ({ id: `diff${i}`, x: 612 + i * 128, y: 580, w: 118, h: 40 })),
    laps: [0, 1].map((i) => ({ id: `laps${i}`, x: 1012 + i * 72, y: 580, w: 62, h: 40 })),
    start: { id: 'start', x: 986, y: 636, w: 230, h: 52 },
  };
}

/** Clickable rectangles on the pause screen. */
export function pauseButtons() {
  return [
    { id: 'resume', x: 490, y: 330, w: 300, h: 54, label: 'RESUME' },
    { id: 'restart', x: 490, y: 396, w: 300, h: 54, label: 'RESTART RACE' },
    { id: 'menu', x: 490, y: 462, w: 300, h: 54, label: 'MAIN MENU' },
  ];
}

/** Clickable rectangles on the results screen (championship goes to standings). */
export function resultsButtons(state) {
  if (state && state.mode === 'championship') {
    return [
      { id: 'standings', x: 330, y: 614, w: 300, h: 50, label: 'CHAMPIONSHIP STANDINGS' },
      { id: 'menu', x: 660, y: 614, w: 280, h: 50, label: 'MAIN MENU' },
    ];
  }
  return [
    { id: 'again', x: 340, y: 614, w: 280, h: 50, label: 'RACE AGAIN' },
    { id: 'menu', x: 660, y: 614, w: 280, h: 50, label: 'CHANGE CAR' },
  ];
}

/** Clickable rectangles on the championship standings screen. */
export function standingsButtons(champ) {
  if (champ && champ.done) {
    return [{ id: 'menu', x: 490, y: 600, w: 300, h: 54, label: 'MAIN MENU' }];
  }
  const next = champ ? TRACK_DEFS[champ.order[champ.round]].name : '';
  return [
    { id: 'next', x: 360, y: 600, w: 320, h: 54, label: `NEXT RACE — ${next}` },
    { id: 'menu', x: 700, y: 600, w: 220, h: 54, label: 'MAIN MENU' },
  ];
}

function drawCarPreview(ctx, def, cx, cy, scale, name = 'YOU') {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  drawCarShape(ctx, { kind: def.kind, body: def.body, trim: def.trim, dark: def.dark, name, steerVis: 0.25 });
  ctx.restore();
}

function statBar(ctx, x, y, label, value, w = 58) {
  text(ctx, label, x, y, 10.5, '#ced4da', 'left', 700);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(x + 30, y - 4.5, w, 9, 4.5); ctx.fill();
  ctx.fillStyle = ACCENT;
  ctx.beginPath(); ctx.roundRect(x + 30, y - 4.5, (w / 10) * value, 9, 4.5); ctx.fill();
  ctx.restore();
}

/** Title menu over the live attract-mode circuit. */
export function drawTitle(ctx, renderer, builtTracks, ui) {
  ctx.save();
  const shade = ctx.createLinearGradient(0, 0, 0, 720);
  shade.addColorStop(0, 'rgba(8,12,18,0.84)');
  shade.addColorStop(0.35, 'rgba(8,12,18,0.5)');
  shade.addColorStop(1, 'rgba(8,12,18,0.8)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1280, 720);
  ctx.restore();

  text(ctx, 'EMBER COAST GP 2', 640, 56, 56, '#ffffff', 'center', 900);
  text(ctx, '3 CIRCUITS · 4 CARS · CHAMPIONSHIP & TIME TRIAL · DRIFT · SLIPSTREAM · NITRO', 640, 98, 16.5, ACCENT, 'center', 800);
  text(ctx, '← → car    ↑ ↓ circuit    V mode    B difficulty    N laps    ENTER or click START', 640, 124, 13.5, '#e9ecef', 'center', 600);

  const buttons = titleButtons();
  // Cars: 2×2 grid with big recognisable renders.
  panel(ctx, 36, 140, 600, 392);
  text(ctx, 'CHOOSE YOUR CAR', 54, 164, 18, ACCENT, 'left', 900);
  buttons.cars.forEach((rect, i) => {
    const def = PLAYER_CARS[i];
    const selected = ui.carIndex === i;
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10); ctx.fill();
    ctx.strokeStyle = selected ? ACCENT : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    ctx.fillStyle = 'rgba(40,46,54,0.9)';
    ctx.beginPath(); ctx.roundRect(rect.x + 14, rect.y + 10, rect.w - 28, 92, 10); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    drawCarPreview(ctx, def, rect.x + rect.w / 2, rect.y + 56, 2.55);
    text(ctx, def.name, rect.x + 16, rect.y + 122, 19, '#ffffff', 'left', 900);
    if (selected) text(ctx, 'SELECTED', rect.x + rect.w - 14, rect.y + 122, 11.5, ACCENT, 'right', 900);
    statBar(ctx, rect.x + 16, rect.y + 145, 'SPD', def.stats.speed, 44);
    statBar(ctx, rect.x + 104, rect.y + 145, 'ACC', def.stats.accel, 44);
    statBar(ctx, rect.x + 192, rect.y + 145, 'GRP', def.stats.grip, 44);
  });

  // Circuits: three stacked cards, silhouettes unmistakably different.
  panel(ctx, 652, 140, 592, 392);
  text(ctx, 'CHOOSE CIRCUIT', 670, 164, 18, ACCENT, 'left', 900);
  buttons.tracks.forEach((rect, i) => {
    const def = TRACK_DEFS[i];
    const selected = ui.trackIndex === i;
    ctx.save();
    ctx.fillStyle = selected ? 'rgba(255,210,63,0.16)' : 'rgba(255,255,255,0.05)';
    ctx.beginPath(); ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 10); ctx.fill();
    ctx.strokeStyle = selected ? ACCENT : 'rgba(255,255,255,0.14)';
    ctx.lineWidth = selected ? 3 : 1.5;
    ctx.stroke();
    ctx.restore();
    renderer.drawTrackCard(def, builtTracks[i], rect.x + 12, rect.y + 8, 196, 94);
    text(ctx, def.name, rect.x + 222, rect.y + 28, 19, '#ffffff', 'left', 900);
    text(ctx, `${builtTracks[i].km} KM · ${def.tagline}`, rect.x + 222, rect.y + 54, 12.5, '#ced4da', 'left', 600);
    const best = ui.bests[def.id];
    text(ctx, best ? `BEST LAP ${formatTime(best)}` : 'NO LAP SET YET', rect.x + 222, rect.y + 80, 13.5, ACCENT, 'left', 800);
    if (selected) text(ctx, 'SELECTED', rect.x + rect.w - 14, rect.y + 26, 11.5, ACCENT, 'right', 900);
  });

  // Mode / difficulty / laps strip.
  panel(ctx, 36, 544, 1208, 148);
  text(ctx, 'MODE', 54, 564, 13, ACCENT, 'left', 900);
  buttons.modes.forEach((rect, i) => button(ctx, rect, MODES[i].name, ui.mode === MODES[i].id, 15));
  text(ctx, MODES.find((m) => m.id === ui.mode)?.blurb ?? '', 54, 640, 13, '#ced4da', 'left', 600);
  text(ctx, 'DIFFICULTY', 612, 564, 13, ACCENT, 'left', 900);
  buttons.diffs.forEach((rect, i) => button(ctx, rect, DIFFICULTIES[i].name, ui.difficulty === i, 14));
  text(ctx, 'Rival pace + rubber-band', 612, 640, 12, '#adb5bd', 'left', 600);
  text(ctx, 'LAPS', 1012, 564, 13, ACCENT, 'left', 900);
  buttons.laps.forEach((rect, i) => button(ctx, rect, i === 0 ? '3' : '5', ui.laps === (i === 0 ? 3 : 5), 16));
  button(ctx, buttons.start, 'START RACE', true, 21);
  text(ctx, 'WASD / arrows drive · SPACE handbrake drift · SHIFT nitro · R reset · P pause · M mute', 640, 706, 12.5, '#e9ecef', 'center', 600);
}

function drawPopups(ctx, state) {
  const player = state.player;
  let y = 268;
  const items = [];
  if (player.drifting && player.driftChain > 25) {
    items.push({ text: `DRIFT +${Math.round(player.driftChain)}`, kind: 'drift', alpha: 1 });
  }
  for (const p of state.popups) {
    items.push({ text: p.text, kind: p.kind, alpha: Math.min(1, (p.ttl - p.t) / 0.4) });
  }
  for (const item of items.slice(-4)) {
    ctx.save();
    ctx.globalAlpha = item.alpha;
    ctx.font = '900 21px Arial, Helvetica, sans-serif';
    const w = ctx.measureText(item.text).width + 34;
    const x = 1252 - w;
    ctx.fillStyle = item.kind === 'apex' ? 'rgba(20,90,60,0.78)' : item.kind === 'position' ? 'rgba(120,90,10,0.8)' : 'rgba(12,16,24,0.78)';
    ctx.beginPath(); ctx.roundRect(x, y - 16, w, 34, 17); ctx.fill();
    ctx.strokeStyle = item.kind === 'apex' ? '#51cf66' : ACCENT;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.text, x + w / 2, y + 1);
    ctx.restore();
    y += 44;
  }
}

/** Race instruments over the world frame. */
export function drawRaceHud(ctx, renderer, state, ui) {
  const player = state.player;
  const tt = state.mode === 'timetrial';
  // Position and lap, top-left.
  panel(ctx, 16, 14, 214, 134);
  if (tt) {
    text(ctx, 'TIME TRIAL', 30, 36, 15, ACCENT, 'left', 900);
    const delta = state.ttDelta;
    text(ctx, delta === null ? '--.---' : formatDelta(delta), 28, 76, 40, delta !== null && delta < 0 ? '#51cf66' : '#ff8787', 'left', 900);
    text(ctx, 'VS BEST LAP GHOST', 30, 106, 11.5, '#adb5bd', 'left', 700);
    text(ctx, `LAP ${player.lap}/${state.laps}`, 30, 130, 19, '#ffffff', 'left', 900);
  } else {
    text(ctx, 'POSITION', 30, 34, 13, '#adb5bd', 'left', 800);
    text(ctx, `${player.position}/${state.cars.length}`, 28, 74, 54, '#ffffff', 'left', 900);
    text(ctx, `LAP ${player.lap}/${state.laps}`, 30, 116, 21, ACCENT, 'left', 900);
    if (player.lap === state.laps && state.phase === 'race') {
      text(ctx, 'FINAL LAP', 216, 116, 14, '#ff6b6b', 'right', 900);
    }
  }
  // Clocks, top-centre.
  panel(ctx, 480, 14, 320, 84);
  text(ctx, formatTime(state.time), 640, 42, 34, '#ffffff', 'center', 900);
  const last = player.lastLap ? formatTime(player.lastLap) : '--:--.---';
  const best = player.bestLap ? formatTime(player.bestLap) : '--:--.---';
  text(ctx, `LAST ${last}   BEST ${best}`, 640, 76, 15, '#ced4da', 'center', 700);
  // Minimap, top-right.
  panel(ctx, 1000, 14, 264, 212);
  text(ctx, state.track.def.name, 1132, 32, 13, ACCENT, 'center', 900);
  renderer.drawMinimap(state, 1010, 42, 244, 172);
  // Position tower with interval gaps, bottom-left (lap list in time trial).
  panel(ctx, 16, 436, 236, 268);
  if (tt) {
    text(ctx, 'LAP TIMES', 30, 458, 13, '#adb5bd', 'left', 800);
    player.lapTimes.forEach((t, i) => {
      text(ctx, `LAP ${i + 1}`, 32, 488 + i * 26, 14, '#f1f3f5', 'left', 700);
      text(ctx, formatTime(t), 238, 488 + i * 26, 14, t === player.bestLap ? ACCENT : '#ced4da', 'right', 800);
    });
    text(ctx, `DRIFT SCORE ${player.driftScore}`, 32, 640, 15, ACCENT, 'left', 900);
    text(ctx, `CLEAN APEXES ${player.apexCount}`, 32, 666, 15, '#8ce99a', 'left', 900);
  } else {
    const { order } = playerGaps(state);
    text(ctx, 'RACE ORDER · INTERVAL', 30, 458, 12.5, '#adb5bd', 'left', 800);
    order.forEach((car, i) => {
      const y = 484 + i * 26;
      if (car.isPlayer) {
        ctx.save();
        ctx.fillStyle = 'rgba(255,210,63,0.2)';
        ctx.beginPath(); ctx.roundRect(24, y - 11, 220, 22, 6); ctx.fill();
        ctx.restore();
      }
      text(ctx, `${i + 1}`, 34, y, 15, '#ffffff', 'left', 900);
      ctx.save();
      ctx.fillStyle = car.body;
      ctx.beginPath(); ctx.roundRect(54, y - 6, 16, 12, 3); ctx.fill();
      ctx.restore();
      text(ctx, car.name, 78, y, 14, car.isPlayer ? ACCENT : '#f1f3f5', 'left', 800);
      let gapText;
      if (state.phase === 'countdown') gapText = '—';
      else if (i === 0) gapText = car.finished ? formatTime(car.finishTime) : 'LEADER';
      else if (car.finished && order[0].finished) gapText = formatGap(car.finishTime - order[i - 1].finishTime);
      else gapText = formatGap(Math.max(0, (order[i - 1].totalDist - car.totalDist) / 235));
      text(ctx, gapText, 240, y, 12.5, '#ced4da', 'right', 700);
    });
  }
  // Speedometer: arc gauge + gear + RPM, nitro and drift score. The
  // readout uses total velocity magnitude so a drifting car still shows
  // its real road speed.
  panel(ctx, 992, 466, 272, 238);
  const kmh = speedToKmh(player.speed);
  const gear = player.forwardSpeed < -4 ? 'R' : `G${gearFor(kmh)}`;
  const cx = 1128;
  const cy = 578;
  const radius = 72;
  const startA = Math.PI * 0.75;
  const sweep = Math.PI * 1.5;
  ctx.save();
  ctx.lineWidth = 13;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.arc(cx, cy, radius, startA, startA + sweep); ctx.stroke();
  ctx.strokeStyle = player.boosting ? '#4dd8ff' : ACCENT;
  ctx.beginPath(); ctx.arc(cx, cy, radius, startA, startA + sweep * Math.min(1, kmh / 340)); ctx.stroke();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  for (const tick of [0, 100, 200, 300]) {
    const a = startA + sweep * (tick / 340);
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (radius - 12), cy + Math.sin(a) * (radius - 12));
    ctx.lineTo(cx + Math.cos(a) * (radius - 4), cy + Math.sin(a) * (radius - 4));
    ctx.stroke();
  }
  ctx.restore();
  text(ctx, `${kmh}`, cx, cy - 8, 52, '#ffffff', 'center', 900);
  text(ctx, 'km/h', cx, cy + 28, 14, '#adb5bd', 'center', 800);
  ctx.save();
  ctx.fillStyle = 'rgba(255,210,63,0.18)';
  ctx.beginPath(); ctx.roundRect(cx + 44, cy - 26, 44, 34, 8); ctx.fill();
  ctx.strokeStyle = ACCENT;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
  text(ctx, gear, cx + 66, cy - 8, 22, ACCENT, 'center', 900);
  // RPM bar.
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(1010, 636, 236, 9, 4.5); ctx.fill();
  ctx.fillStyle = rpmFor(kmh) > 0.85 ? '#ff6b6b' : '#8ce99a';
  ctx.beginPath(); ctx.roundRect(1010, 636, 236 * rpmFor(kmh), 9, 4.5); ctx.fill();
  // Nitro bar.
  ctx.fillStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath(); ctx.roundRect(1010, 654, 236, 13, 6.5); ctx.fill();
  ctx.fillStyle = '#4dd8ff';
  ctx.beginPath(); ctx.roundRect(1010, 654, 236 * (player.nitro / 100), 13, 6.5); ctx.fill();
  ctx.restore();
  text(ctx, 'NITRO · SHIFT', 1010, 682, 11.5, '#a5e8ff', 'left', 800);
  text(ctx, `DRIFT ${player.driftScore}`, 1246, 682, 11.5, ACCENT, 'right', 900);
  if (player.drafting) text(ctx, 'SLIPSTREAM', cx, 494, 16, '#4dd8ff', 'center', 900);
  else if (player.drifting) text(ctx, 'DRIFTING', cx, 494, 16, ACCENT, 'center', 900);

  drawPopups(ctx, state);

  // Centre messages.
  if (state.phase === 'countdown') {
    text(ctx, state.track.def.name, 640, 120, 20, ACCENT, 'center', 900);
    if (state.lights >= 1) {
      const numeral = `${4 - state.lights}`;
      ctx.save();
      ctx.font = '900 190px Arial, Helvetica, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 14;
      ctx.strokeStyle = 'rgba(10,12,16,0.85)';
      ctx.strokeText(numeral, 640, 280);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(numeral, 640, 280);
      ctx.restore();
    } else {
      text(ctx, 'GET READY', 640, 280, 54, '#ffffff', 'center', 900);
    }
    panel(ctx, 470, 540, 340, 108);
    for (let i = 0; i < 3; i += 1) {
      ctx.save();
      ctx.fillStyle = i < state.lights ? '#e63b2e' : '#3a3f47';
      ctx.beginPath(); ctx.arc(580 + i * 60, 570, 19, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#14181f'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();
    }
    text(ctx, 'HOLD W — KEEP THE REV IN THE GREEN', 640, 604, 12.5, '#e9ecef', 'center', 700);
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(500, 620, 280, 14, 7); ctx.fill();
    ctx.fillStyle = 'rgba(55,178,77,0.8)';
    ctx.fillRect(500 + 280 * 0.62, 620, 280 * 0.34, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(500 + 280 * (player.rev / 100) - 2, 617, 4, 20);
    ctx.restore();
  } else if (state.bannerT > 0 && state.banner) {
    const alpha = Math.min(1, state.bannerT / 0.5);
    ctx.save();
    ctx.globalAlpha = alpha;
    const big = state.banner === 'FINISH' || state.banner === 'FINAL LAP';
    ctx.font = `900 ${big ? 66 : 42}px Arial, Helvetica, sans-serif`;
    const w = ctx.measureText(state.banner).width + 56;
    ctx.fillStyle = 'rgba(10,14,20,0.6)';
    ctx.beginPath(); ctx.roundRect(640 - w / 2, 150 - (big ? 46 : 32), w, big ? 92 : 64, 16); ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    text(ctx, state.banner, 640, 152, big ? 66 : 42, state.banner === 'FINISH' ? ACCENT : '#ffffff', 'center', 900);
    ctx.restore();
  }
  if (player.wrongWay && state.phase === 'race') {
    text(ctx, 'WRONG WAY!', 640, 300, 34, '#ff6b6b', 'center', 900);
  } else if (player.offTrack && state.phase === 'race' && player.speed > 60) {
    text(ctx, 'OFF TRACK — GRIP LOST', 640, 300, 17, '#ffb3b3', 'center', 800);
  }
  if (state.phase === 'race' && state.time < 7) {
    text(ctx, 'W accelerate · S brake · A/D steer · SPACE drift · SHIFT nitro · R reset', 640, 700, 13, 'rgba(248,249,250,0.85)', 'center', 600);
  }
  if (ui.muted) text(ctx, 'MUTED (M)', 640, 118, 13, '#adb5bd', 'center', 700);
}

/** Pause overlay. */
export function drawPause(ctx) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,18,0.62)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.restore();
  text(ctx, 'PAUSED', 640, 250, 54, '#ffffff', 'center', 900);
  text(ctx, 'The field waits with you.', 640, 292, 16, '#ced4da', 'center', 600);
  for (const rect of pauseButtons()) button(ctx, rect, rect.label, rect.id === 'resume');
}

const CONFETTI = (() => {
  const rng = createRng(20261203);
  const colors = ['#ffd23f', '#e63b2e', '#4dabf7', '#51cf66', '#f76707', '#e64980', '#ffffff'];
  return Array.from({ length: 110 }, () => ({
    x: 260 + rng() * 760, y: rng() * 340, fall: 30 + rng() * 55,
    w: 5 + rng() * 6, rot: rng() * Math.PI, color: colors[Math.floor(rng() * colors.length)],
  }));
})();

function drawConfetti(ctx, animT) {
  ctx.save();
  for (const piece of CONFETTI) {
    const y = 60 + ((piece.y + animT * piece.fall) % 320);
    ctx.save();
    ctx.translate(piece.x, y);
    ctx.rotate(piece.rot + animT * 1.7);
    ctx.fillStyle = piece.color;
    ctx.fillRect(-piece.w / 2, -2.5, piece.w, 5);
    ctx.restore();
  }
  ctx.restore();
}

function drawTrophy(ctx, cx, cy) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = '#ffd23f';
  ctx.strokeStyle = '#b8860b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-22, -24);
  ctx.lineTo(22, -24);
  ctx.quadraticCurveTo(20, 6, 6, 12);
  ctx.lineTo(6, 22);
  ctx.lineTo(14, 22);
  ctx.lineTo(14, 30);
  ctx.lineTo(-14, 30);
  ctx.lineTo(-14, 22);
  ctx.lineTo(-6, 22);
  ctx.lineTo(-6, 12);
  ctx.quadraticCurveTo(-20, 6, -22, -24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.beginPath(); ctx.arc(-27, -14, 8, Math.PI * 0.4, Math.PI * 1.5); ctx.stroke();
  ctx.beginPath(); ctx.arc(27, -14, 8, Math.PI * 1.5, Math.PI * 0.6, true); ctx.stroke();
  ctx.fillStyle = '#fff3bf';
  ctx.beginPath(); ctx.ellipse(-8, -14, 5, 9, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Podium results after the player crosses the line for the last time. */
export function drawResults(ctx, state, ui) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,18,0.58)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.restore();
  const playerResult = state.results.find((r) => r.isPlayer);
  const pos = playerResult.position;
  const tt = state.mode === 'timetrial';
  panel(ctx, 230, 34, 820, 642);
  drawConfetti(ctx, ui.animT ?? 0);
  const headline = tt ? 'TIME TRIAL COMPLETE' : pos === 1 ? 'VICTORY!' : pos <= 3 ? `PODIUM — P${pos}` : `FINISH — P${pos}`;
  text(ctx, headline, 640, 82, 46, pos === 1 || tt ? ACCENT : '#ffffff', 'center', 900);
  text(ctx, `${state.track.def.name} · ${state.laps} LAPS · YOUR TIME ${formatTime(playerResult.time)} · BEST LAP ${formatTime(playerResult.bestLap)}`, 640, 118, 14.5, '#ced4da', 'center', 700);
  if (state.champInfo) {
    const ci = state.champInfo;
    ctx.save();
    ctx.fillStyle = 'rgba(255,210,63,0.16)';
    ctx.beginPath(); ctx.roundRect(400, 132, 480, 34, 17); ctx.fill();
    ctx.strokeStyle = ACCENT;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    text(ctx, `+${ci.pointsEarned} PTS · CHAMPIONSHIP P${ci.standing} · ROUND ${ci.round}/3`, 640, 150, 16, ACCENT, 'center', 900);
  }

  if (!tt) {
    // Podium: P1 centre and raised, P2/P3 at the sides.
    const baseY = 348;
    const slots = [
      { row: state.results[1], x: 420, h: 68, label: '2' },
      { row: state.results[0], x: 580, h: 100, label: '1' },
      { row: state.results[2], x: 740, h: 50, label: '3' },
    ];
    for (const slot of slots) {
      if (!slot.row) continue;
      ctx.save();
      ctx.fillStyle = slot.label === '1' ? '#8a6d1f' : '#3d444d';
      ctx.beginPath(); ctx.roundRect(slot.x, baseY - slot.h, 150, slot.h, 6); ctx.fill();
      ctx.strokeStyle = slot.label === '1' ? ACCENT : PANEL_EDGE;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      text(ctx, slot.label, slot.x + 75, baseY - slot.h / 2, 38, '#ffffff', 'center', 900);
      drawCarPreview(ctx, slot.row, slot.x + 75, baseY - slot.h - 32, 2.3, slot.row.name);
      text(ctx, slot.row.name, slot.x + 75, baseY - slot.h - 70, 17, slot.row.isPlayer ? ACCENT : '#ffffff', 'center', 900);
    }
    drawTrophy(ctx, 402, 84);
    drawTrophy(ctx, 878, 84);
  } else {
    text(ctx, formatTime(playerResult.bestLap), 640, 210, 64, '#ffffff', 'center', 900);
    text(ctx, 'BEST LAP', 640, 250, 15, ACCENT, 'center', 900);
    text(ctx, `DRIFT SCORE ${playerResult.driftScore} · CLEAN APEXES ${playerResult.apexCount}`, 640, 292, 17, '#ced4da', 'center', 800);
    playerResult.lapTimes.forEach((t, i) => {
      text(ctx, `LAP ${i + 1}  ${formatTime(t)}`, 640, 326 + i * 24, 15, t === playerResult.bestLap ? ACCENT : '#f1f3f5', 'center', 700);
    });
  }

  const tableY = tt ? 452 : 384;
  text(ctx, 'POS', 280, tableY, 12.5, '#adb5bd', 'left', 800);
  text(ctx, 'DRIVER', 352, tableY, 12.5, '#adb5bd', 'left', 800);
  text(ctx, 'TIME / GAP', 700, tableY, 12.5, '#adb5bd', 'right', 800);
  text(ctx, 'BEST LAP', 862, tableY, 12.5, '#adb5bd', 'right', 800);
  if (state.mode === 'championship') text(ctx, 'PTS', 980, tableY, 12.5, '#adb5bd', 'right', 800);
  state.results.forEach((row, i) => {
    const y = tableY + 26 + i * 23;
    if (row.isPlayer) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,210,63,0.2)';
      ctx.beginPath(); ctx.roundRect(262, y - 11, 756, 22, 6); ctx.fill();
      ctx.restore();
    }
    text(ctx, `${row.position}`, 280, y, 16, row.position === 1 ? ACCENT : '#ffffff', 'left', 900);
    ctx.save();
    ctx.fillStyle = row.body;
    ctx.beginPath(); ctx.roundRect(326, y - 6, 18, 12, 3); ctx.fill();
    ctx.restore();
    text(ctx, row.name, 352, y, 15, row.isPlayer ? ACCENT : '#f1f3f5', 'left', 800);
    const timeText = row.position === 1 ? formatTime(row.time) : row.finished ? formatGap(row.gap) : `${formatGap(row.gap)}*`;
    text(ctx, timeText, 700, y, 14.5, '#e9ecef', 'right', 700);
    text(ctx, row.bestLap ? formatTime(row.bestLap) : '--:--.---', 862, y, 13.5, '#ced4da', 'right', 700);
    if (state.mode === 'championship') {
      text(ctx, `+${CHAMP_POINTS[row.position - 1] ?? 0}`, 980, y, 14.5, ACCENT, 'right', 900);
    }
  });
  if (ui.newBest) text(ctx, 'NEW BEST LAP FOR THIS CIRCUIT!', 640, 596, 15, ACCENT, 'center', 900);
  else if (!tt) text(ctx, '* still racing when you finished — gap projected from track distance', 640, 596, 11.5, '#adb5bd', 'center', 600);
  for (const rect of resultsButtons(state)) button(ctx, rect, rect.label, rect.id === 'again' || rect.id === 'standings', 16);
}

/** Championship standings between rounds, and the champion screen at the end. */
export function drawStandings(ctx, champ, ui) {
  ctx.save();
  ctx.fillStyle = 'rgba(8,12,18,0.66)';
  ctx.fillRect(0, 0, 1280, 720);
  ctx.restore();
  panel(ctx, 290, 64, 700, 590);
  drawConfetti(ctx, ui.animT ?? 0);
  if (champ.done) {
    text(ctx, 'CHAMPION', 640, 116, 52, ACCENT, 'center', 900);
    text(ctx, champ.champion === 'YOU' ? 'YOU WIN THE TITLE!' : `${champ.champion} WINS THE TITLE`, 640, 162, 26, '#ffffff', 'center', 900);
    drawTrophy(ctx, 640, 216);
  } else {
    text(ctx, 'CHAMPIONSHIP STANDINGS', 640, 116, 38, '#ffffff', 'center', 900);
    text(ctx, `AFTER ROUND ${champ.round} OF 3 · NEXT: ${TRACK_DEFS[champ.order[champ.round]].name}`, 640, 156, 16, ACCENT, 'center', 800);
  }
  const rows = Object.entries(champ.points)
    .map(([name, points]) => ({ name, points, wins: champ.wins[name] ?? 0 }))
    .sort((a, b) => b.points - a.points || b.wins - a.wins);
  const topY = champ.done ? 280 : 210;
  text(ctx, 'POS', 350, topY, 13, '#adb5bd', 'left', 800);
  text(ctx, 'DRIVER', 430, topY, 13, '#adb5bd', 'left', 800);
  text(ctx, 'WINS', 760, topY, 13, '#adb5bd', 'right', 800);
  text(ctx, 'POINTS', 920, topY, 13, '#adb5bd', 'right', 800);
  rows.forEach((row, i) => {
    const y = topY + 34 + i * 36;
    if (row.name === 'YOU') {
      ctx.save();
      ctx.fillStyle = 'rgba(255,210,63,0.2)';
      ctx.beginPath(); ctx.roundRect(332, y - 15, 616, 30, 8); ctx.fill();
      ctx.restore();
    }
    text(ctx, `${i + 1}`, 350, y, 19, i === 0 ? ACCENT : '#ffffff', 'left', 900);
    text(ctx, row.name, 430, y, 18, row.name === 'YOU' ? ACCENT : '#f1f3f5', 'left', 800);
    text(ctx, `${row.wins}`, 760, y, 16, '#ced4da', 'right', 700);
    text(ctx, `${row.points}`, 920, y, 19, '#ffffff', 'right', 900);
  });
  for (const rect of standingsButtons(champ)) button(ctx, rect, rect.label, rect.id === 'next', 15);
}
