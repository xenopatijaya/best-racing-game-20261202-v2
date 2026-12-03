// Boot and the one loop: input every frame, the race advanced in fixed
// 1/60 s steps, then the world and HUD painted. Screens: title (live
// attract circuit behind the menus), race, paused, results and the
// championship standings. Modes: single race, a 3-round championship
// with points, and a solo time trial against a best-lap ghost.
//
// ?seed=N fixes the rival behaviour. ?shot=menu|cover|start|results stages
// that scene instead of running the loop and sets window.__shotReady.

import { BEST_KEY, CHAMP_POINTS, MODES, PLAYER_CARS, STEP } from './config.js';
import { TRACK_DEFS, buildTrack, pointAt } from './track.js';
import { EV_APEX, EV_BUMP, EV_DRIFT, EV_FINAL_LAP, EV_FINISH, EV_GO, EV_LAP, EV_LIGHT, EV_NITRO, EV_POSITION, EV_SCRAPE, createRace, createRng, resetCarToTrack, stepRace } from './race.js';
import { ACTION_BACK, ACTION_CONFIRM, ACTION_DIFF, ACTION_LAPS, ACTION_MODE, ACTION_MUTE, ACTION_PAUSE, ACTION_RESET, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { drawPause, drawRaceHud, drawResults, drawStandings, drawTitle, pauseButtons, resultsButtons, standingsButtons, titleButtons } from './hud.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const tracks = TRACK_DEFS.map((def) => buildTrack(def));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBests() {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(BEST_KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveBests(bests) {
  try {
    window.localStorage.setItem(BEST_KEY, JSON.stringify(bests));
  } catch {
    // Storage can be off; best laps then last this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, seed, tracks);
  renderer.setTrack(scene.state.track, seed);
  let painted = 0;
  function paint() {
    if (scene.screen === 'title') {
      renderer.drawOverview(scene.state);
      drawTitle(canvas.getContext('2d'), renderer, tracks, scene.ui);
    } else if (scene.screen === 'results') {
      renderer.drawRace(scene.state);
      drawResults(canvas.getContext('2d'), scene.state, scene.ui);
    } else {
      renderer.drawRace(scene.state);
      drawRaceHud(canvas.getContext('2d'), renderer, scene.state, scene.ui);
    }
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function freshChamp() {
  const points = { YOU: 0 };
  const wins = { YOU: 0 };
  for (const name of ['VEX', 'MIRA', 'KODA', 'JUNO', 'RHEA', 'TAJ', 'SOL']) {
    points[name] = 0;
    wins[name] = 0;
  }
  return { round: 0, order: [0, 1, 2], points, wins, done: false, champion: null };
}

function champStanding(champ, name) {
  const rows = Object.entries(champ.points)
    .map(([n, p]) => ({ n, p, w: champ.wins[n] ?? 0 }))
    .sort((a, b) => b.p - a.p || b.w - a.w);
  return rows.findIndex((r) => r.n === name) + 1;
}

function runGame() {
  const input = createInput(canvas);
  const ui = {
    carIndex: 0, trackIndex: 0, mode: 'single', difficulty: 1, laps: 3,
    bests: readBests(), muted: false, newBest: false, animT: 0,
  };
  let screen = 'title';
  let raceCount = 0;
  let champ = null;
  let demo = createRace(tracks[0], PLAYER_CARS[0], createRng(seed), true);
  let state = demo;
  renderer.setTrack(tracks[0], seed);
  let accumulator = 0;
  let last = performance.now();
  let prevMenuDir = { dx: 0, dy: 0 };

  function announce(message) {
    status.textContent = message;
  }

  function currentTrack() {
    if (ui.mode === 'championship' && champ) return tracks[champ.order[champ.round]];
    return tracks[ui.trackIndex];
  }

  function startRace() {
    raceCount += 1;
    if (ui.mode === 'championship' && !champ) champ = freshChamp();
    const track = currentTrack();
    renderer.setTrack(track, seed + raceCount * 7919);
    renderer.resetSkids();
    state = createRace(track, PLAYER_CARS[ui.carIndex], createRng(seed + raceCount * 104729), false, {
      laps: ui.laps, difficulty: ui.difficulty, mode: ui.mode,
    });
    ui.newBest = false;
    screen = 'race';
    accumulator = 0;
    audio.wake();
    const roundText = ui.mode === 'championship' ? ` Championship round ${champ.round + 1} of 3.` : '';
    announce(`Race started on ${track.def.name}. ${ui.laps} laps.${roundText} Hold W for the launch.`);
  }

  function backToTitle() {
    champ = null;
    demo = createRace(tracks[ui.trackIndex], PLAYER_CARS[ui.carIndex], createRng(seed + raceCount * 31), true);
    state = demo;
    renderer.setTrack(tracks[ui.trackIndex], seed);
    screen = 'title';
    announce('Ember Coast GP 2 menu. Choose a car, circuit and mode, then start the race.');
  }

  function finishRace() {
    screen = 'results';
    const trackId = state.track.def.id;
    const best = state.player.bestLap;
    if (best && (!ui.bests[trackId] || best < ui.bests[trackId])) {
      ui.bests[trackId] = best;
      ui.newBest = true;
      saveBests(ui.bests);
    }
    const pos = state.player.position;
    if (ui.mode === 'championship' && champ) {
      for (const row of state.results) {
        champ.points[row.name] = (champ.points[row.name] ?? 0) + (CHAMP_POINTS[row.position - 1] ?? 0);
        if (row.position === 1) champ.wins[row.name] = (champ.wins[row.name] ?? 0) + 1;
      }
      champ.round += 1;
      if (champ.round >= 3) {
        champ.done = true;
        const rows = Object.entries(champ.points)
          .map(([n, p]) => ({ n, p, w: champ.wins[n] ?? 0 }))
          .sort((a, b) => b.p - a.p || b.w - a.w);
        champ.champion = rows[0].n;
      }
      state.champInfo = {
        pointsEarned: CHAMP_POINTS[pos - 1] ?? 0,
        standing: champStanding(champ, 'YOU'),
        round: champ.round,
      };
    }
    if (pos <= 3 && state.mode !== 'timetrial') audio.podium();
    announce(`Finished P${pos}. ${pos === 1 ? 'Victory.' : ''} Press Enter to continue.`);
  }

  function playEvents(events) {
    if (events & EV_LIGHT) audio.light(false);
    if (events & EV_GO) audio.light(true);
    if (events & EV_LAP) audio.lap(false);
    if (events & EV_FINAL_LAP) audio.lap(true);
    if (events & EV_FINISH) audio.finish();
    if (events & EV_SCRAPE) audio.scrape();
    if (events & EV_BUMP) audio.bump();
    if (events & EV_NITRO) audio.nitro();
    if (events & EV_DRIFT) audio.drift(120);
    if (events & EV_APEX) audio.apex();
    if (events & EV_POSITION) audio.position();
  }

  function hit(rect, click) {
    return click && click.x >= rect.x && click.x <= rect.x + rect.w && click.y >= rect.y && click.y <= rect.y + rect.h;
  }

  function refreshDemo() {
    renderer.setTrack(tracks[ui.trackIndex], seed);
    demo = createRace(tracks[ui.trackIndex], PLAYER_CARS[ui.carIndex], createRng(seed), true);
    state = demo;
  }

  function handleTitleInput(actions, click) {
    const dir = input.menuDirection();
    if (dir.dx !== 0 && prevMenuDir.dx === 0) {
      ui.carIndex = (ui.carIndex + dir.dx + PLAYER_CARS.length) % PLAYER_CARS.length;
      audio.wake(); audio.click();
    }
    if (dir.dy !== 0 && prevMenuDir.dy === 0) {
      ui.trackIndex = (ui.trackIndex + dir.dy + tracks.length) % tracks.length;
      refreshDemo();
      audio.wake(); audio.click();
    }
    prevMenuDir = dir;
    if (actions & ACTION_MODE) {
      const i = MODES.findIndex((m) => m.id === ui.mode);
      ui.mode = MODES[(i + 1) % MODES.length].id;
      audio.wake(); audio.click();
    }
    if (actions & ACTION_DIFF) {
      ui.difficulty = (ui.difficulty + 1) % 3;
      audio.wake(); audio.click();
    }
    if (actions & ACTION_LAPS) {
      ui.laps = ui.laps === 3 ? 5 : 3;
      audio.wake(); audio.click();
    }
    const buttons = titleButtons();
    if (click) {
      buttons.cars.forEach((rect, i) => { if (hit(rect, click)) { ui.carIndex = i; audio.wake(); audio.click(); } });
      buttons.tracks.forEach((rect, i) => {
        if (hit(rect, click) && ui.trackIndex !== i) {
          ui.trackIndex = i;
          refreshDemo();
          audio.wake(); audio.click();
        }
      });
      buttons.modes.forEach((rect, i) => { if (hit(rect, click)) { ui.mode = MODES[i].id; audio.wake(); audio.click(); } });
      buttons.diffs.forEach((rect, i) => { if (hit(rect, click)) { ui.difficulty = i; audio.wake(); audio.click(); } });
      buttons.laps.forEach((rect, i) => { if (hit(rect, click)) { ui.laps = i === 0 ? 3 : 5; audio.wake(); audio.click(); } });
      if (hit(buttons.start, click)) startRace();
    } else if (actions & ACTION_CONFIRM) {
      startRace();
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    const click = input.takeClick();
    if (actions & ACTION_MUTE) ui.muted = audio.toggleMute();
    if (screen === 'title') {
      handleTitleInput(actions, click);
    } else if (screen === 'race') {
      if (actions & ACTION_PAUSE) { screen = 'paused'; announce('Paused.'); }
      else if (actions & ACTION_RESET && state.phase === 'race') resetCarToTrack(state, state.player);
    } else if (screen === 'paused') {
      const chosen = pauseButtons().find((rect) => hit(rect, click));
      if (chosen?.id === 'resume' || (!chosen && (actions & (ACTION_PAUSE | ACTION_CONFIRM)))) { screen = 'race'; announce('Racing.'); }
      else if (chosen?.id === 'restart') startRace();
      else if (chosen?.id === 'menu' || (actions & ACTION_BACK)) backToTitle();
    } else if (screen === 'results') {
      const chosen = resultsButtons(state).find((rect) => hit(rect, click));
      if (chosen?.id === 'standings') { screen = 'standings'; announce('Championship standings.'); }
      else if (chosen?.id === 'again' || (!chosen && (actions & ACTION_CONFIRM))) {
        if (ui.mode === 'championship' && champ) { screen = 'standings'; announce('Championship standings.'); }
        else startRace();
      } else if (chosen?.id === 'menu') backToTitle();
    } else if (screen === 'standings') {
      const chosen = standingsButtons(champ).find((rect) => hit(rect, click));
      if (chosen?.id === 'next' || (!chosen && (actions & ACTION_CONFIRM) && champ && !champ.done)) startRace();
      else if (chosen?.id === 'menu' || (actions & ACTION_BACK)) backToTitle();
    }
  }

  function step() {
    if (screen === 'title') {
      stepRace(demo, { steer: 0, throttle: false, brake: false, handbrake: false, nitro: false }, STEP);
      return;
    }
    if (screen !== 'race') return;
    const events = stepRace(state, input.drive(), STEP);
    playEvents(events);
    if (state.phase === 'finished') finishRace();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    ui.animT += 1 / 60;
    handleActions();
    if (screen === 'title' || screen === 'race') {
      while (accumulator >= STEP && (screen === 'title' || screen === 'race')) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const ctx = canvas.getContext('2d');
    if (screen === 'title') {
      renderer.drawOverview(demo);
      drawTitle(ctx, renderer, tracks, ui);
    } else if (screen === 'results') {
      renderer.drawRace(state);
      drawResults(ctx, state, ui);
    } else if (screen === 'standings') {
      renderer.drawRace(state);
      drawStandings(ctx, champ, ui);
    } else {
      renderer.drawRace(state);
      drawRaceHud(ctx, renderer, state, ui);
      if (screen === 'paused') drawPause(ctx);
    }
    const racing = screen === 'race' && state.phase === 'race';
    audio.setEngine(Math.min(1, Math.abs(state.player.forwardSpeed) / 360), state.player.slide, racing);
    audio.music(1 / 60, racing);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'race') {
      screen = 'paused';
      announce('Paused.');
    }
  });

  // Hooks for the headless playtest: read the live state, start a race, and
  // drop the player just before the finish line to exercise the results path.
  window.__game = {
    get screen() { return screen; },
    get state() { return state; },
    get ui() { return ui; },
    get champ() { return champ; },
    startRace,
    backToTitle,
    debugFinish() {
      if (screen !== 'race') return false;
      const L = state.track.length;
      const player = state.player;
      player.totalDist = state.laps * L - 160;
      player.lap = state.laps;
      player.lapsDone = state.laps - 1;
      player.lapStart = state.time - 40;
      const p = pointAt(state.track, player.totalDist, 0);
      player.x = p.x; player.y = p.y; player.heading = p.heading;
      player.idx = p.index; player.arc = ((player.totalDist % L) + L) % L;
      player.vx = Math.cos(p.heading) * 240;
      player.vy = Math.sin(p.heading) * 240;
      state.ghost.lapDist0 = player.totalDist - 1000;
      return true;
    },
  };

  announce('Ember Coast GP 2. Choose a car, circuit and mode, then press Enter to race.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
