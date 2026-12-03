# EMBER COAST GP 2 — 3 Circuits, 4 Cars, Championship Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/xenopatijaya/best-racing-game-20261202-v2/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/xenopatijaya/best-racing-game-20261202-v2/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Entry for [make.fun — "Make the best racing game"](https://make.fun/bounty/best-racing-game-20261202-2000) (`best-racing-game-20261202-2000`, $100, top 50 paid).

**EMBER COAST GP 2** is a complete top-down grand prix that runs offline in a desktop browser from its own files — no build step, no network, no external assets. Race 3 or 5 laps against 7 AI rivals across three circuits you can tell apart at a glance, in single races, a 3-round championship with points, or a solo time trial against your own best-lap ghost. The camera rides close so the cars are big, speed reads in a still — tyre smoke, skid marks, nitro flames, slipstream lines — and corners pay for braking early: drift points bank into nitro, clean apexes ping, and the final lap goes down to the last corner.

## The race

- **Three circuits that play differently.** *Ember Coast GP* is a fast sunset loop — sea on the east, a long main straight, the Esses and the Ember Hairpin. *Quarry Switchbacks* is angular and dusty, all zigzags where braking early is the whole game. *Volcano Rim GP* runs at dusk on basalt: a tight hairpin around a lava pool, ash esses under floodlights, headlights on.
- **Four cars that play differently.** KESTREL GT (balanced), VIPER F (open-wheel top speed, nervous grip), BADGER R (rally launch and drift grip) and ORCA P (low, wide prototype — huge top speed and grip, lazy off the line), each with its own silhouette and stat trade-offs.
- **Three modes.** Single Race; Championship (Ember → Quarry → Volcano, points 25-18-15-12-10-8-6-4, standings between rounds, a champion at the end); Time Trial (solo, best-lap ghost car, live delta readout). Difficulty ROOKIE / PRO / LEGEND scales rival pace and rubber-banding. Laps 3 or 5.
- **A field that stays close.** Seven named rivals brake for corners, fight for the racing line, swing wide to overtake, dive inside, recover from spins, and breathe their pace so the pack never settles into a train.
- **Corners reward braking early.** Real grip physics: carry too much speed in and the car slides wide onto the runoff, loses grip and time. Handbrake drifts build a points chain that banks into nitro; clipping a clean apex pays a bonus; the slipstream boost rewards patience.
- **A start that feels like a start.** Grid on the main straight under a named gantry, a huge 3-2-1 countdown, and a launch rev meter — hold the rev in the green for a perfect launch, over-rev and you wheelspin.
- **A finish that celebrates.** Podium with the top three cars, trophy and confetti, championship points, full results table with times, gaps and best laps.

## Controls

| Input | Action |
| --- | --- |
| W / ↑ | Accelerate (hold during the countdown for the launch) |
| S / ↓ | Brake / reverse |
| A D / ← → | Steer |
| SPACE | Handbrake — drift |
| SHIFT / N | Nitro boost |
| R | Reset car to the track |
| P / ESC | Pause |
| M | Mute |
| ← → / ↑ ↓ | Menu: choose car / circuit |
| V / B / N | Menu: cycle mode / difficulty / laps |
| ENTER / click | Start, confirm, next race |
| Mouse | Click cars, circuits, modes and buttons; hold and move to steer |

## Screens and HUD

Title menu with four car cards (big car renders, stat bars), three circuit cards with unmistakable silhouettes and lengths, mode / difficulty / lap selectors over the live circuit; countdown grid; race HUD (position `2/8`, lap `3/3` with FINAL LAP call, race clock, last/best lap, arc speedometer with gear and RPM, nitro and drift score, position tower with interval gaps, full-track minimap with sectors, drift/apex/position popups); pause; podium results; championship standings. Speed reads in the frame: tyre smoke and persistent skid marks on drifts, dust off-track, sparks on scrapes, nitro flames, slipstream wind lines, speed streaks and a close camera that eases out as velocity climbs. Sound is fully synthesised (engine, tyres, countdown, drift chimes, apex pings, podium jingle) with a mute toggle.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Hand-in check:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/` — the playable game: `index.html` plus ES modules in `game/src/` (`config`, `track`, `input`, `audio`, `race`, `render`, `hud`, `shots`, `main`), hand-written canvas 2D, no library.
- `screenshots/` — four real 1280×720 renders of the game (final-lap cover battle, breadth menu, countdown grid, P1 championship podium).
- `main.ts` — copies `game/` and `screenshots/` to the output and writes `dossier.json` via `vendor/makefun-game.ts` (kit copy, unchanged).
- `serve.ts` — local static server for `game/`.

Original idea, art, sounds and names. MIT licensed — see `LICENSE`.
