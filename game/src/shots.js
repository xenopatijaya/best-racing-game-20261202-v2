// Deterministic screenshot scenes behind ?shot=menu|cover|start|results.
// Each scene plays the real simulation forward with an aggressive AI
// driving the player's car, so every frame is a moment a real race
// actually produced: the breadth menu over the volcano dusk, a final-lap
// sunset battle with smoke and nitro, the countdown grid under the
// gantry, and a championship P1 podium.

import { CHAMP_POINTS, PLAYER_CARS, STEP } from './config.js';
import { curvatureAhead } from './track.js';
import { aiDrive, createRace, createRng, stepRace } from './race.js';

const COVER_LIMIT_STEPS = 60 * 220;
const RESULTS_LIMIT_STEPS = 60 * 420;

/** Clean fast autopilot: AI line, aggressive nitro, committed overtakes. */
function cleanAutopilot(state) {
  if (state.phase === 'countdown') {
    return { steer: 0, throttle: state.player.rev < 80, brake: false, handbrake: false, nitro: false };
  }
  const input = aiDrive(state, state.player, STEP);
  const player = state.player;
  const speed = Math.abs(player.forwardSpeed);
  const curv = curvatureAhead(state.track, player.idx, 60 + speed * 0.8);
  if ((player.drafting && player.nitro > 20) || (player.nitro > 45 && curv < 0.002)) input.nitro = true;
  // Skilled-driver craft: brake later than the AI field into the bends.
  const latAccel = 235 + (player.spec.grip - 6) * 24;
  const vCorner = Math.sqrt(latAccel / Math.max(curv, 0.00035));
  if (input.brake && speed < vCorner * 1.09 + 12) {
    input.brake = false;
    input.throttle = speed < vCorner * 1.05;
  }
  // Overtake override: when a rival blocks the road ahead on a straight
  // or gentle bend, commit to the open side with throttle and nitro
  // instead of lifting behind them. Never override corner braking.
  if (curv < 0.0025 && speed < vCorner + 18) {
    for (const other of state.cars) {
      if (other === player) continue;
      const gap = other.totalDist - player.totalDist;
      if (gap > 4 && gap < 72 && Math.abs(other.lateral - player.lateral) < 27) {
        const side = player.lateral <= other.lateral ? -1 : 1;
        input.steer = Math.max(-1, Math.min(1, input.steer + side * 0.55));
        input.throttle = true;
        input.brake = false;
        if (player.nitro > 22) input.nitro = true;
        break;
      }
    }
  }
  // Inside dive: close behind a rival approaching a bend, take the
  // inside line (the racing-line side) with late braking.
  if (curv >= 0.0025) {
    const aheadLine = state.track.line[(player.idx + 30) % state.track.count];
    for (const other of state.cars) {
      if (other === player) continue;
      const gap = other.totalDist - player.totalDist;
      if (gap > 6 && gap < 95 && Math.abs(other.lateral - player.lateral) < 34) {
        const side = aheadLine > 6 ? 1 : aheadLine < -6 ? -1 : (player.lateral <= other.lateral ? -1 : 1);
        input.steer = Math.max(-1, Math.min(1, input.steer + side * 0.5));
        if (speed < vCorner * 1.12 + 10) { input.brake = false; input.throttle = true; }
        break;
      }
    }
  }
  return input;
}

/**
 * Cover autopilot: clean AI line with nitro and straight-line overtakes
 * while the position is earned, then handbrake drifts on the final lap
 * so the frame shows smoke and angle. No late braking — that spins.
 */
function autopilot(state) {
  if (state.phase === 'countdown') {
    return { steer: 0, throttle: state.player.rev < 80, brake: false, handbrake: false, nitro: false };
  }
  const input = aiDrive(state, state.player, STEP);
  const player = state.player;
  const speed = Math.abs(player.forwardSpeed);
  const curv = curvatureAhead(state.track, player.idx, 60 + speed * 0.8);
  if ((player.drafting && player.nitro > 20) || (player.nitro > 45 && curv < 0.002)) input.nitro = true;
  if (curv < 0.0025) {
    for (const other of state.cars) {
      if (other === player) continue;
      const gap = other.totalDist - player.totalDist;
      if (gap > 4 && gap < 72 && Math.abs(other.lateral - player.lateral) < 27) {
        const side = player.lateral <= other.lateral ? -1 : 1;
        input.steer = Math.max(-1, Math.min(1, input.steer + side * 0.55));
        input.throttle = true;
        input.brake = false;
        if (player.nitro > 22) input.nitro = true;
        break;
      }
    }
  }
  if (player.lap >= state.laps && curv > 0.0012 && curv < 0.005 && speed > 250) {
    // Final-lap show drift through the fast bends: handbrake plus firm
    // lock toward the bend so the rear steps out at speed.
    const bendSign = Math.sign(state.track.curvature[(player.idx + 24) % state.track.count] || 1);
    input.handbrake = true;
    input.steer = bendSign * 0.5;
    input.throttle = true;
    input.brake = false;
  }
  return input;
}

function runSteps(state, steps, stopWhen = null, drive = autopilot) {
  for (let i = 0; i < steps; i += 1) {
    stepRace(state, drive(state), STEP);
    if (stopWhen && stopWhen(state)) break;
  }
}

function baseUi() {
  return {
    carIndex: 3, trackIndex: 2, mode: 'championship', difficulty: 1, laps: 3,
    bests: { ember: 22.766, quarry: 26.412 }, muted: false, newBest: false, animT: 1.3,
  };
}

/**
 * Stage the named scene. Returns the screen to draw plus the race state and
 * menu selection the HUD needs. `tracks` holds the three built circuits.
 */
export function stageShot(name, seed, tracks) {
  const ui = baseUi();
  if (name === 'menu') {
    const state = createRace(tracks[2], PLAYER_CARS[3], createRng(seed), true);
    runSteps(state, 60 * 7);
    return { screen: 'title', state, ui };
  }
  if (name === 'start') {
    // Volcano dusk start: grid on the crater straight, numeral 2 up,
    // headlights on, rev held in the green.
    const state = createRace(tracks[2], PLAYER_CARS[0], createRng(seed), false, { laps: 3, difficulty: 1, mode: 'single' });
    runSteps(state, 60 * 4, (s) => s.lights >= 2);
    ui.carIndex = 0;
    ui.trackIndex = 2;
    ui.mode = 'single';
    return { screen: 'race', state, ui };
  }
  if (name === 'results') {
    // Championship round 1 on Ember, staged until the player wins it:
    // try neighbouring seeds (still fully deterministic) for a P1.
    let best = null;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      const state = createRace(tracks[0], PLAYER_CARS[0], createRng(seed + attempt * 131), false, { laps: 3, difficulty: 0, mode: 'championship' });
      runSteps(state, RESULTS_LIMIT_STEPS, (s) => s.phase === 'finished', cleanAutopilot);
      if (!best || state.player.position < best.player.position) best = state;
      if (state.player.position === 1) break;
    }
    const pos = best.player.position;
    best.champInfo = { pointsEarned: CHAMP_POINTS[pos - 1] ?? 0, standing: pos, round: 1 };
    ui.carIndex = 0;
    ui.trackIndex = 0;
    return { screen: 'results', state: best, ui };
  }
  // Cover: final-lap sunset battle on Ember — player P1/P2, mid-drift or
  // boosting past rivals on the coastal sweeper, smoke and skids in frame.
  // Pass one scores every step; pass two replays deterministically to
  // the best step, so the frame is one a real race produced. Neighbouring
  // seeds are tried until a P1/P2 final-lap battle exists.
  let bestSeed = seed;
  let bestStep = 0;
  let bestScore = -Infinity;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const trySeed = seed + attempt * 131;
    const probe = createRace(tracks[0], PLAYER_CARS[0], createRng(trySeed), false, { laps: 3, difficulty: 0, mode: 'single' });
    let attemptBestStep = 0;
    let attemptBestScore = -Infinity;
    for (let step = 1; step <= COVER_LIMIT_STEPS; step += 1) {
      stepRace(probe, autopilot(probe), STEP);
      if (probe.phase !== 'race' || probe.player.lap < 3) continue;
      if (probe.player.position > 2) continue;
      const speed = probe.player.speed;
      const nearCars = probe.cars.filter((c) => !c.isPlayer && Math.abs(c.totalDist - probe.player.totalDist) < 140).length;
      const smoke = probe.particles.filter((p) => p.kind === 'smoke').length;
      // The frame must show a battle: a rival in shot, speed that reads,
      // and drift or boost evidence in the still.
      if (nearCars < 1) continue;
      if (speed < 276 && !(probe.player.drifting && speed >= 266)) continue;
      if (!probe.player.drifting && !probe.player.boosting && smoke < 2) continue;
      const frac = (((probe.player.totalDist % probe.track.length) + probe.track.length) % probe.track.length) / probe.track.length;
      let score = speed * 1.2 + nearCars * 115 + smoke * 20;
      if (probe.player.drifting) score += 240;
      if (probe.player.boosting) score += 95;
      if (probe.player.drafting) score += 70;
      if (probe.player.position === 1) score += 55;
      if (probe.popups.length) score += 85;
      if (probe.player.driftChain > 20) score += 90;
      if (frac > 0.06 && frac < 0.38) score += 80;
      if (score > attemptBestScore) { attemptBestScore = score; attemptBestStep = step; }
    }
    if (attemptBestScore > bestScore) {
      bestScore = attemptBestScore;
      bestStep = attemptBestStep;
      bestSeed = trySeed;
    }
    if (bestScore > 700) break;
  }
  const state = createRace(tracks[0], PLAYER_CARS[0], createRng(bestSeed), false, { laps: 3, difficulty: 0, mode: 'single' });
  runSteps(state, Math.max(bestStep, 60 * 20));
  ui.carIndex = 0;
  ui.trackIndex = 0;
  ui.mode = 'single';
  return { screen: 'race', state, ui };
}
