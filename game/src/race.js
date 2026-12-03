// Race simulation: arcade car physics with grip and drift, seven AI rivals
// that brake for corners and fight for the racing line, lap timing, live
// positions, slipstream, nitro, drift scoring, clean-apex bonuses, a
// time-trial best-lap ghost and the countdown start. Pure simulation —
// this file never draws; render.js and hud.js read the state it produces.

import { BARRIER_MARGIN, DIFFICULTIES, FIELD_SIZE, RACE_LAPS, RIVALS, ROAD_HALF_WIDTH } from './config.js';
import { curvatureAhead, locateOnTrack, onRoad, pointAt } from './track.js';

export const EV_LIGHT = 1;
export const EV_GO = 2;
export const EV_LAP = 4;
export const EV_FINAL_LAP = 8;
export const EV_FINISH = 16;
export const EV_SCRAPE = 32;
export const EV_BUMP = 64;
export const EV_NITRO = 128;
export const EV_POSITION = 256;
export const EV_DRIFT = 512;
export const EV_APEX = 1024;

const CAR_RADIUS = 25;
const COUNTDOWN_GO = 3.1;
const MAX_SKIDS = 6000;

/** Small seeded generator so screenshot scenes repeat frame for frame. */
export function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapAngle(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function makeCar(name, isPlayer, spec, paint, skill, aggression, rng) {
  return {
    name, isPlayer, spec,
    kind: paint.kind, body: paint.body, trim: paint.trim, dark: paint.dark,
    skill, aggression,
    x: 0, y: 0, vx: 0, vy: 0, heading: 0, steerVis: 0,
    idx: 0, arc: 0, lateral: 0, totalDist: 0,
    lap: 1, lapStart: 0, lastLap: null, bestLap: null, lapTimes: [],
    finished: false, finishTime: null, position: FIELD_SIZE,
    nitro: 35, boosting: false, boostT: 0, wheelspinT: 0,
    slide: 0, drifting: false, offTrack: false, scrapeT: 0,
    drafting: false, wrongWay: false, speed: 0, forwardSpeed: 0,
    launchDelay: 0, mistakeT: 0, wobblePhase: rng() * Math.PI * 2,
    pacePhase: rng() * Math.PI * 2, pacePeriod: 14 + rng() * 18,
    rev: 0, bumpT: 0, stuckT: 0, recoverT: 0,
    driftScore: 0, driftChain: 0, driftIdleT: 0, apexCount: 0, lastPopup: 0,
    lapsDone: 0, recoveries: 0,
  };
}

/**
 * Fresh race state on the grid: player fifth, fastest rival on pole.
 * opts: { laps, difficulty (index into DIFFICULTIES), mode }.
 * Time trial runs the player solo against a best-lap ghost.
 */
export function createRace(track, playerDef, rng, demo = false, opts = {}) {
  const laps = opts.laps ?? RACE_LAPS;
  const difficulty = DIFFICULTIES[opts.difficulty ?? 1] ?? DIFFICULTIES[1];
  const mode = opts.mode ?? 'single';
  const player = makeCar('YOU', true, playerDef, playerDef, 1, 0.6, rng);
  const solo = mode === 'timetrial' && !demo;
  const rivals = solo ? [] : RIVALS.map((r) => makeCar(r.name, false, {
    topSpeed: 330, accel: 156, brake: 300,
    grip: r.kind === 'rally' ? 8.2 : r.kind === 'formula' ? 6.4 : r.kind === 'prototype' ? 7.9 : 7.3,
    steerRate: 2.6,
  }, r, r.skill, r.aggression, rng));
  const gridOrder = solo ? [player] : [rivals[0], rivals[1], rivals[2], rivals[3], player, rivals[4], rivals[5], rivals[6]];
  const cars = [player, ...rivals];
  const state = {
    track, cars, player, rng, demo, laps, difficulty, mode,
    phase: demo ? 'race' : 'countdown',
    time: 0, countdownT: 0, lights: 0, goAt: COUNTDOWN_GO + rng() * 0.5,
    particles: [], skids: [], popups: [], banner: null, bannerT: 0, results: null,
    playerPosition: solo ? 1 : 5, shake: 0, revQuality: null, stepCount: 0,
    champInfo: null,
    ghost: { samples: [], bestSamples: null, sampleT: 0, lapDist0: 0 },
    ttDelta: null, ghostCar: null,
  };
  gridOrder.forEach((car, slot) => {
    const row = Math.floor(slot / 2);
    const col = slot % 2;
    placeCar(state, car, -52 - row * 72, col === 0 ? -28 : 28);
    car.position = slot + 1;
  });
  if (demo) {
    cars.forEach((car, i) => {
      placeCar(state, car, i * (track.length / FIELD_SIZE) + rng() * 120, (rng() - 0.5) * 40);
      const p = pointAt(track, car.arc, car.lateral);
      car.vx = Math.cos(p.heading) * 200;
      car.vy = Math.sin(p.heading) * 200;
    });
  }
  computePositions(state);
  return state;
}

function placeCar(state, car, arc, lateral) {
  const p = pointAt(state.track, arc, lateral);
  car.x = p.x; car.y = p.y; car.heading = p.heading;
  car.idx = p.index; car.arc = arc; car.lateral = lateral;
  car.totalDist = arc;
  car.vx = 0; car.vy = 0;
}

/** Put a car back on the centreline where it is, rolling slowly. */
export function resetCarToTrack(state, car) {
  const p = pointAt(state.track, car.arc, 0);
  car.x = p.x; car.y = p.y; car.heading = p.heading;
  car.vx = Math.cos(p.heading) * 30;
  car.vy = Math.sin(p.heading) * 30;
  car.lateral = 0;
}

function spawnParticle(state, kind, x, y, vx, vy, life, size) {
  if (state.particles.length > 720) return;
  state.particles.push({ kind, x, y, vx, vy, life, maxLife: life, size });
}

/** Floating score popup for the player (drift, apex, position). One per kind. */
export function addPopup(state, text, kind = 'info') {
  const existing = state.popups.find((p) => p.kind === kind);
  if (existing) { existing.text = text; existing.t = 0; return; }
  state.popups.push({ text, kind, t: 0, ttl: 1.9 });
  if (state.popups.length > 4) state.popups.shift();
}

/** AI driver: chase a point on the racing line, brake for the bend ahead. */
export function aiDrive(state, car, dt) {
  const track = state.track;
  const speed = Math.abs(car.forwardSpeed);
  // Recovery: a spun car facing down the track U-turns instead of driving
  // the wrong way, and a beached car reverses out before trying again.
  const tangentHeading = Math.atan2(track.tangent[car.idx * 2 + 1], track.tangent[car.idx * 2]);
  const headingError = wrapAngle(tangentHeading - car.heading);
  // Stuck detection runs first and is never reset by the branches below:
  // a car pinned nose-to-wall must still time out into recovery.
  if (speed < 18 && state.phase === 'race' && state.time > 3) {
    car.stuckT += dt;
    if (car.stuckT > 0.8) {
      car.stuckT = 0;
      car.recoveries += 1;
      // After three failed recoveries the car is reset to the centreline
      // rolling slowly, so no rival can beach itself for a whole race.
      if (car.recoveries >= 3) { resetCarToTrack(state, car); car.recoveries = 0; }
      else car.recoverT = 2.2;
    }
  } else {
    car.stuckT = 0;
  }
  if (car.recoverT > 0) {
    car.recoverT -= dt;
    if (Math.cos(headingError) > 0.2) car.recoverT = 0;
    return { steer: -Math.sign(headingError || 1), throttle: false, brake: true, handbrake: false, nitro: false };
  }
  if (Math.cos(headingError) < -0.15) {
    // Facing down the track. Rolling forward: brake and turn. Otherwise
    // reverse with the lock that swings the nose back toward the racing
    // direction (in reverse, steering acts inverted, hence the sign).
    if (car.forwardSpeed > 40) {
      return { steer: Math.max(-1, Math.min(1, headingError * 2)), throttle: false, brake: true, handbrake: false, nitro: false };
    }
    return { steer: -Math.sign(headingError || 1), throttle: false, brake: true, handbrake: false, nitro: false };
  }
  // Short lookahead: the car steers at a point just ahead on the road, so
  // it follows the bend instead of chord-cutting across the infield. The
  // target is anchored to the car's true arc position, never totalDist:
  // off-track progress is discounted, so totalDist can lag behind the car
  // and would put the target behind it, deadlocking the steering.
  const lookahead = 26 + speed * 0.34;
  const targetArc = car.arc + lookahead;
  const base = pointAt(track, targetArc, 0);
  let offset = base.line + Math.sin(state.time * 0.3 + car.wobblePhase) * 9 * (1.25 - car.skill);
  // Overtaking: swing wide off the line early when a slower car blocks
  // the road ahead, and lift off only at the last moment instead of
  // rear-ending it when the swing has no room.
  let followSpeed = Infinity;
  for (const other of state.cars) {
    if (other === car) continue;
    const gap = other.totalDist - car.totalDist;
    if (gap > 4 && gap < 112 && Math.abs(other.lateral - car.lateral) < 28) {
      const side = car.lateral <= other.lateral ? -1 : 1;
      offset = other.lateral + side * (40 + car.aggression * 16);
      if (gap < 34) followSpeed = Math.abs(other.forwardSpeed) + 14;
      break;
    }
  }
  offset = Math.max(-48, Math.min(48, offset));
  const target = pointAt(track, targetArc, offset);
  const angleDiff = wrapAngle(Math.atan2(target.y - car.y, target.x - car.x) - car.heading);
  const steer = Math.max(-1, Math.min(1, angleDiff * 2.3));

  const latAccel = 235 + (car.spec.grip - 6) * 24;
  const curv = curvatureAhead(track, car.idx, 46 + speed * 1.05);
  let vCorner = Math.sqrt(latAccel / Math.max(curv, 0.00035));
  // Pace breathes per driver over the race (each on their own period) so
  // the field never settles into a static train: gaps open, close, swap.
  let pace = car.skill * (1 + Math.sin(state.time * (Math.PI * 2 / car.pacePeriod) + car.pacePhase) * 0.013);
  if (!car.isPlayer) pace *= state.difficulty.pace;
  if (!state.demo && !car.isPlayer) {
    const gapToPlayer = state.player.totalDist - car.totalDist;
    pace *= 1 + Math.max(-0.04, Math.min(0.055, gapToPlayer / 3800)) * state.difficulty.rubber;
  }
  if (car.mistakeT > 0) { vCorner *= 1.14; car.mistakeT -= dt; }
  else if (state.rng() < 0.00045) car.mistakeT = 0.7;
  const vTarget = Math.min(car.spec.topSpeed * pace, vCorner, followSpeed);
  const nitro = car.nitro > 52 && curv < 0.0016 && Math.abs(angleDiff) < 0.12;
  return {
    steer,
    throttle: car.forwardSpeed < vTarget - 3,
    brake: car.forwardSpeed > vTarget + 12,
    handbrake: Math.abs(angleDiff) > 0.85 && speed > 150 && car.skill > 0.97,
    nitro,
  };
}

function stepCar(state, car, input, dt, events) {
  const spec = car.spec;
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  const rx = -fy;
  const ry = fx;
  let vf = car.vx * fx + car.vy * fy;
  let vl = car.vx * rx + car.vy * ry;

  car.offTrack = !onRoad(car.lateral);
  const topEff = (spec.topSpeed + (car.boosting ? 78 : 0)) * (car.offTrack ? 0.36 : 1);
  const accelEff = spec.accel * (car.offTrack ? 0.42 : 1) * (car.wheelspinT > 0 ? 0.45 : 1);

  car.boosting = false;
  if (input.nitro && car.nitro > 1 && vf > 40) {
    car.boosting = true;
    car.nitro = Math.max(0, car.nitro - 30 * dt);
    if (car.isPlayer && car.boostT <= 0) events.value |= EV_NITRO;
    car.boostT = 0.25;
    vf += 205 * dt;
    for (let i = 0; i < 2; i += 1) {
      spawnParticle(state, 'flame', car.x - fx * 26, car.y - fy * 26, -fx * 150 + (state.rng() - 0.5) * 40, -fy * 150 + (state.rng() - 0.5) * 40, 0.3, 10);
    }
  } else if (car.boostT > 0) car.boostT -= dt;
  if (car.wheelspinT > 0) car.wheelspinT -= dt;

  if (input.throttle) vf += accelEff * dt;
  if (input.brake) {
    if (vf > 6) vf -= spec.brake * dt;
    else vf = Math.max(-62, vf - 90 * dt);
  }
  if (input.handbrake) vf -= Math.sign(vf) * Math.min(Math.abs(vf), 150 * dt);
  if (car.drafting && input.throttle) vf += 58 * dt;
  const dragK = spec.accel / (spec.topSpeed * spec.topSpeed);
  vf -= dragK * vf * Math.abs(vf) * dt;
  if (vf > topEff) vf -= (vf - topEff) * 2.2 * dt;
  vf -= vf * 0.06 * dt;

  const gripEff = spec.grip * (input.handbrake ? 0.3 : 1) * (car.offTrack ? 0.72 : 1);
  vl *= Math.exp(-gripEff * dt);

  const speedFactor = Math.max(0, Math.min(1, Math.abs(vf) / 110));
  const steerRate = spec.steerRate * (input.handbrake ? 1.35 : 1);
  car.heading += input.steer * steerRate * speedFactor * (vf < 0 ? -1 : 1) * dt;
  car.steerVis += (input.steer - car.steerVis) * Math.min(1, dt * 14);

  // Recompose velocity in the pre-steer basis: the velocity stays fixed in
  // the world while the nose rotates, so a slip angle (and real drift)
  // develops whenever the driver turns faster than the tyres can follow.
  car.vx = fx * vf + rx * vl;
  car.vy = fy * vf + ry * vl;
  car.x += car.vx * dt;
  car.y += car.vy * dt;
  car.forwardSpeed = vf;
  car.speed = Math.hypot(car.vx, car.vy);
  car.slide = Math.min(1, Math.abs(vl) / Math.max(70, Math.abs(vf)));
  car.drifting = car.slide > 0.34 && Math.abs(vf) > 80;

  const prevIdx = car.idx;
  const located = locateOnTrack(state.track, car.x, car.y, car.idx);
  car.idx = located.index;
  const prevArc = car.arc;
  car.arc = located.arc;
  car.lateral = located.lateral;
  let delta = car.arc - prevArc;
  const L = state.track.length;
  if (delta > L / 2) delta -= L;
  if (delta < -L / 2) delta += L;
  // A car covers at most ~7 units a step plus a collision shove; anything
  // larger is a centreline match glitch, never real progress.
  delta = Math.max(-30, Math.min(30, delta));
  // Track limits: progress earned off the asphalt counts at a third rate,
  // so cutting a hairpin across the infield never pays.
  if (Math.abs(car.lateral) > ROAD_HALF_WIDTH + 6 && delta > 0) delta *= 0.3;
  car.totalDist += delta;

  // Clean apex: cross a curvature peak close to the racing line at speed.
  if (car.isPlayer && !state.demo && state.phase === 'race' && !car.offTrack && Math.abs(vf) > 140) {
    const count = state.track.count;
    const span = ((car.idx - prevIdx) % count + count) % count;
    if (span > 0 && span < 40) {
      for (const apex of state.track.apexes) {
        const rel = ((apex - prevIdx) % count + count) % count;
        if (rel > 0 && rel <= span && Math.abs(car.lateral - state.track.line[apex]) < 19) {
          car.apexCount += 1;
          car.nitro = Math.min(100, car.nitro + 6);
          events.value |= EV_APEX;
          addPopup(state, 'CLEAN APEX +EXIT', 'apex');
          break;
        }
      }
    }
  }

  // Barriers: the tyre wall at the edge of the runoff. The car is
  // projected back along its own track normal — never teleported to an
  // offset point, which at a sharp V could land on the far leg.
  const limit = ROAD_HALF_WIDTH + BARRIER_MARGIN;
  if (Math.abs(car.lateral) > limit) {
    const nx = state.track.normal[car.idx * 2];
    const ny = state.track.normal[car.idx * 2 + 1];
    const excess = Math.abs(car.lateral) - limit;
    car.x -= nx * Math.sign(car.lateral) * excess;
    car.y -= ny * Math.sign(car.lateral) * excess;
    const outward = car.vx * nx + car.vy * ny;
    if (Math.sign(outward) === Math.sign(car.lateral)) {
      car.vx -= nx * outward * 1.25;
      car.vy -= ny * outward * 1.25;
    }
    car.vx *= 0.86; car.vy *= 0.86;
    car.lateral = Math.sign(car.lateral) * limit;
    // Deflect along the wall instead of beaching nose-first: turn the
    // heading partway toward the forward track direction so the car
    // scrapes along the tyres and keeps rolling the right way.
    const tangentHeading = Math.atan2(state.track.tangent[car.idx * 2 + 1], state.track.tangent[car.idx * 2]);
    const err = wrapAngle(tangentHeading - car.heading);
    car.heading += err * 0.42;
    if (car.scrapeT <= 0) {
      car.scrapeT = 0.4;
      for (let i = 0; i < 5; i += 1) {
        spawnParticle(state, 'spark', car.x, car.y, (state.rng() - 0.5) * 220, (state.rng() - 0.5) * 220, 0.3, 2.5);
      }
      if (car.isPlayer) { events.value |= EV_SCRAPE; state.shake = Math.min(1, state.shake + 0.55); }
    }
  }
  if (car.scrapeT > 0) car.scrapeT -= dt;
  if (car.bumpT > 0) car.bumpT -= dt;

  // Tyre smoke, skid marks, dust and the nitro economy. Drift points build
  // a chain while sliding; banking the chain pays out nitro.
  if (car.drifting && !car.offTrack) {
    for (const side of [-1, 1]) {
      spawnParticle(state, 'smoke',
        car.x - fx * 20 + rx * side * 13, car.y - fy * 20 + ry * side * 13,
        -car.vx * 0.1 + rx * side * 26, -car.vy * 0.1 + ry * side * 26, 0.95, 12);
    }
    if (state.stepCount % 2 === 0) {
      state.skids.push({ x: car.x - fx * 18, y: car.y - fy * 18, heading: car.heading });
      if (state.skids.length > MAX_SKIDS) state.skids.splice(0, state.skids.length - MAX_SKIDS);
    }
    car.driftChain += dt * (car.slide * 260 + Math.abs(vf) * 0.35);
    car.driftIdleT = 0;
    car.nitro = Math.min(100, car.nitro + 4.5 * dt);
  } else if (car.driftChain > 0) {
    car.driftIdleT += dt;
    if (car.driftIdleT > 0.6) {
      const banked = Math.round(car.driftChain);
      car.driftScore += banked;
      car.nitro = Math.min(100, car.nitro + banked * 0.07);
      if (car.isPlayer && banked >= 30) {
        events.value |= EV_DRIFT;
        addPopup(state, `DRIFT +${banked}`, 'drift');
      }
      car.driftChain = 0;
      car.driftIdleT = 0;
    }
  }
  if (car.offTrack && car.speed > 60) {
    spawnParticle(state, 'dust', car.x, car.y, -car.vx * 0.2 + (state.rng() - 0.5) * 40, -car.vy * 0.2, 0.8, 11);
  }
  if (car.drafting) car.nitro = Math.min(100, car.nitro + 7 * dt);
  if (!car.offTrack && car.speed > 175 && Math.abs(input.steer) > 0.25 && car.scrapeT <= 0) {
    car.nitro = Math.min(100, car.nitro + 2.4 * dt);
  }
  const tangentDot = fx * state.track.tangent[car.idx * 2] + fy * state.track.tangent[car.idx * 2 + 1];
  car.wrongWay = tangentDot < -0.35 && car.speed > 45;

  // Laps and the finish. Lap boundaries are counted once each from
  // lapsDone, so a car oscillating across the line can never double-count.
  const laps = state.laps;
  if (state.demo) {
    car.lap = Math.floor(Math.max(0, car.totalDist) / L) % laps + 1;
  } else if (!car.finished) {
    car.lap = Math.min(laps, car.lapsDone + 1);
    if (car.totalDist >= (car.lapsDone + 1) * L && state.time - car.lapStart > 8) {
      const lapTime = state.time - car.lapStart;
      car.lastLap = lapTime;
      car.lapTimes.push(lapTime);
      const isBest = car.bestLap === null || lapTime < car.bestLap;
      if (isBest) car.bestLap = lapTime;
      if (car.isPlayer) onPlayerLap(state, isBest);
      car.lapStart = state.time;
      car.lapsDone += 1;
      car.lap = Math.min(laps, car.lapsDone + 1);
      if (car.lapsDone >= laps) {
        car.finished = true;
        car.finishTime = state.time;
        if (car.isPlayer) events.value |= EV_FINISH;
      } else if (car.isPlayer) {
        events.value |= car.lap === laps ? EV_FINAL_LAP : EV_LAP;
        setBanner(state, car.lap === laps ? 'FINAL LAP' : `LAP ${car.lap} — ${lapTime.toFixed(3)}`);
      }
    }
  }
}

/** Time-trial bookkeeping at a lap boundary: bank the ghost if it was the best lap. */
function onPlayerLap(state, isBest) {
  if (state.mode !== 'timetrial') return;
  if (isBest && state.ghost.samples.length > 20) {
    state.ghost.bestSamples = state.ghost.samples;
  }
  state.ghost.samples = [];
  state.ghost.sampleT = 0;
  state.ghost.lapDist0 = state.player.totalDist;
}

function setBanner(state, text) {
  state.banner = text;
  state.bannerT = 2.4;
}

function collideCars(state, events) {
  const cars = state.cars;
  for (let i = 0; i < cars.length; i += 1) {
    for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CAR_RADIUS * 2;
      if (dist > 0.01 && dist < minDist) {
        // Soft push: separate fully so cars never stack or overlap, and
        // trade a little momentum instead of stopping dead.
        const push = (minDist - dist) / 2;
        const ux = dx / dist;
        const uy = dy / dist;
        a.x -= ux * push; a.y -= uy * push;
        b.x += ux * push; b.y += uy * push;
        const closing = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
        a.vx -= ux * closing * 0.32; a.vy -= uy * closing * 0.32;
        b.vx += ux * closing * 0.32; b.vy += uy * closing * 0.32;
        a.vx *= 0.96; a.vy *= 0.96; b.vx *= 0.96; b.vy *= 0.96;
        if (Math.abs(closing) > 55 && a.bumpT <= 0 && b.bumpT <= 0) {
          a.bumpT = 0.5; b.bumpT = 0.5;
          for (let k = 0; k < 4; k += 1) {
            spawnParticle(state, 'spark', (a.x + b.x) / 2, (a.y + b.y) / 2, (state.rng() - 0.5) * 180, (state.rng() - 0.5) * 180, 0.25, 2.2);
          }
          if (a.isPlayer || b.isPlayer) { events.value |= EV_BUMP; state.shake = Math.min(1, state.shake + 0.4); }
        }
      }
    }
  }
}

function updateDrafting(state) {
  for (const car of state.cars) {
    car.drafting = false;
    for (const other of state.cars) {
      if (other === car) continue;
      const gap = other.totalDist - car.totalDist;
      if (gap > 10 && gap < 62 && Math.abs(other.lateral - car.lateral) < 17 && car.speed > 120) {
        car.drafting = true;
        break;
      }
    }
  }
}

/** Rank every car: finishers by time, the rest by distance covered. */
export function computePositions(state) {
  const order = [...state.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalDist - a.totalDist;
  });
  order.forEach((car, i) => { car.position = i + 1; });
  return order;
}

function buildResults(state) {
  const order = computePositions(state);
  const winner = order[0];
  const winnerTime = winner.finished ? winner.finishTime : state.time;
  state.results = order.map((car) => {
    let gap;
    if (car === winner) gap = 0;
    else if (car.finished) gap = car.finishTime - winnerTime;
    else gap = Math.max(0.001, (winner.totalDist - car.totalDist) / 235);
    return {
      name: car.name, isPlayer: car.isPlayer, kind: car.kind, body: car.body,
      trim: car.trim, dark: car.dark,
      position: car.position, finished: car.finished,
      time: car.finished ? car.finishTime : null, gap,
      bestLap: car.bestLap, lapTimes: [...car.lapTimes],
      driftScore: car.driftScore, apexCount: car.apexCount,
    };
  });
}

/** Record and replay the time-trial ghost; maintain the live delta readout. */
function updateGhost(state, dt) {
  if (state.mode !== 'timetrial' || state.phase !== 'race') return;
  const player = state.player;
  const ghost = state.ghost;
  ghost.sampleT += dt;
  const lapElapsed = state.time - player.lapStart;
  const lapDist = player.totalDist - ghost.lapDist0;
  if (ghost.sampleT >= 0.1) {
    ghost.sampleT = 0;
    ghost.samples.push({ t: lapElapsed, d: lapDist, x: player.x, y: player.y, heading: player.heading });
  }
  state.ghostCar = null;
  state.ttDelta = null;
  const best = ghost.bestSamples;
  if (!best || best.length < 2) return;
  // Ghost position at the same lap-clock moment.
  let lo = 0;
  let hi = best.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (best[mid].t < lapElapsed) lo = mid + 1; else hi = mid;
  }
  const s = best[Math.min(lo, best.length - 1)];
  state.ghostCar = { x: s.x, y: s.y, heading: s.heading, kind: player.kind, body: player.body, trim: player.trim, dark: player.dark, steerVis: 0, name: 'GHOST' };
  // Delta: how long the ghost needed to reach the player's current distance.
  let glo = 0;
  let ghi = best.length - 1;
  while (glo < ghi) {
    const mid = (glo + ghi) >> 1;
    if (best[mid].d < lapDist) glo = mid + 1; else ghi = mid;
  }
  const gs = best[Math.min(glo, best.length - 1)];
  state.ttDelta = lapElapsed - gs.t;
}

/** Advance the whole race one fixed step. Returns the event bitmask. */
export function stepRace(state, playerInput, dt) {
  const events = { value: 0 };
  state.stepCount += 1;
  if (state.bannerT > 0) state.bannerT -= dt;
  state.shake = Math.max(0, state.shake - dt * 2.4);
  for (let i = state.popups.length - 1; i >= 0; i -= 1) {
    state.popups[i].t += dt;
    if (state.popups[i].t > state.popups[i].ttl) state.popups.splice(i, 1);
  }

  if (state.phase === 'countdown') {
    state.countdownT += dt;
    const lightsNow = state.countdownT < 0.7 ? 0 : state.countdownT < 1.5 ? 1 : state.countdownT < 2.3 ? 2 : 3;
    if (lightsNow > state.lights) { state.lights = lightsNow; events.value |= EV_LIGHT; }
    if (playerInput.throttle) state.player.rev = Math.min(100, state.player.rev + dt * 62);
    else state.player.rev = Math.max(0, state.player.rev - dt * 40);
    for (const car of state.cars) {
      if (!car.isPlayer) car.rev = 55 + state.rng() * 45;
    }
    if (state.countdownT >= state.goAt) {
      state.phase = 'race';
      state.time = 0;
      events.value |= EV_GO;
      const rev = state.player.rev;
      if (rev >= 62 && rev <= 96) { state.player.boostT = 0.7; state.revQuality = 'PERFECT LAUNCH'; }
      else if (rev > 96) { state.player.wheelspinT = 0.75; state.revQuality = 'WHEELSPIN'; }
      else state.revQuality = 'LAUNCH';
      setBanner(state, state.revQuality);
      for (const car of state.cars) {
        car.lapStart = 0;
        car.launchDelay = car.isPlayer ? 0 : 0.05 + state.rng() * 0.65;
      }
      state.ghost.lapDist0 = state.player.totalDist;
    }
    updateParticles(state, dt);
    return events.value;
  }

  state.time += dt;
  updateDrafting(state);
  for (const car of state.cars) {
    let input;
    if (car.isPlayer && !state.demo) input = playerInput;
    else input = aiDrive(state, car, dt);
    if (car.launchDelay > 0) {
      car.launchDelay -= dt;
      // Handbrake holds the car on the grid; the brake pedal would reverse it.
      input = { steer: 0, throttle: false, brake: false, handbrake: true, nitro: false };
    }
    if (car.isPlayer && state.player.boostT > 0 && state.time < 1.2) {
      car.vx += Math.cos(car.heading) * 85 * dt;
      car.vy += Math.sin(car.heading) * 85 * dt;
    }
    stepCar(state, car, input, dt, events);
  }
  collideCars(state, events);
  updateGhost(state, dt);
  const before = state.playerPosition;
  computePositions(state);
  state.playerPosition = state.player.position;
  if (!state.demo && state.phase === 'race' && state.cars.length > 1 && state.playerPosition !== before && state.time > 2) {
    events.value |= EV_POSITION;
    if (state.playerPosition < before) {
      setBanner(state, `P${state.playerPosition} — NICE MOVE`);
      addPopup(state, '+1 POSITION', 'position');
    }
  }
  if (!state.demo && state.phase === 'race' && state.player.finished) {
    state.phase = 'finished';
    buildResults(state);
    setBanner(state, 'FINISH');
  }
  updateParticles(state, dt);
  return events.value;
}

function updateParticles(state, dt) {
  const list = state.particles;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    const p = list[i];
    p.life -= dt;
    if (p.life <= 0) { list.splice(i, 1); continue; }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - dt * 1.6;
    p.vy *= 1 - dt * 1.6;
  }
}

/** Gap in seconds from the player to the car ahead and behind, for the HUD tower. */
export function playerGaps(state) {
  const order = computePositions(state);
  const idx = order.indexOf(state.player);
  const ahead = idx > 0 ? order[idx - 1] : null;
  const behind = idx < order.length - 1 ? order[idx + 1] : null;
  const toSeconds = (dist) => Math.abs(dist) / 235;
  return {
    order,
    aheadGap: ahead ? toSeconds(ahead.totalDist - state.player.totalDist) : null,
    behindGap: behind ? toSeconds(state.player.totalDist - behind.totalDist) : null,
  };
}
