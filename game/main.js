// main.js — APEX GRIP: bootstrap, game loop, input, race flow and camera.
// The game: 3 laps of the Meridian Ring, 6 cars, rain on lap 2, and a pit
// call you have to make: fuel is weight, tyres wear, nitro is finite.

import { buildCentreline, buildBrakeZones, pointAt, headingAt, nearestSample, PIT, TRACK_WIDTH, CONTROL_POINTS } from './track/circuit.js';
import { weatherAt, gripAt, offTrackGrip, GRIP } from './track/grip.js';
import { makeCarState, stepCar, speedKmh } from './car/physics.js';
import { makeTyres, wearStep, tyreGrip, tyreAdvice, freshTyres } from './car/tyres.js';
import { makeFuel, fuelStep, fuelWeightKg, fuelPercent, fuelAdvice, refuel, FUEL } from './car/fuel.js';
import { makeNitro, fireNitro, nitroStep, nitroAdvice, NITRO } from './car/nitro.js';
import { RIVALS, makeRival, driveRival } from './race/rivals.js';
import { makeRaceState, computePositions, gapTo, crossLine, formatLapTime, raceMessage, TOTAL_LAPS } from './race/pitwall.js';
import { defaultSetup, setupSummary, SETUPS } from './race/garage.js';
import { drawWorld, drawSpeedLines } from './render/trackview.js';
import { drawHud, drawCountdown } from './ui/hud.js';
import { drawGarage, drawResults } from './ui/screens.js';
import { makeSynth, ensureAudio, updateAudio, beep } from './audio/synth.js';

const W = 1280;
const H = 800;
const canvas = document.getElementById('game');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot'); // garage | grid | race | finish (screenshot mode)

const centreline = buildCentreline(CONTROL_POINTS);
const brakeZones = buildBrakeZones(centreline);
const race = makeRaceState(centreline.length);
const synth = makeSynth();

let setup = defaultSetup();
let cars = [];
let player = null;
let particles = [];
let camX = 1600;
let camY = 330;
let scale = 0.62;
let garageButtons = [];
let hover = null;
let keys = {};
let lastTime = performance.now();
let finishShownAt = 0;
let countdownStep = -1;

const PLAYER_DEF = {
  name: 'YOU', number: 1, colour: '#ffd32a', helmet: '#e84118',
  skill: 1.0, aggression: 0.85, pitLap: 0, isPlayer: true,
};

function makeRacer(def, row, side) {
  const s = (centreline.length - 70 - row * 58) % centreline.length;
  const p = pointAt(centreline, s);
  const lat = side * 30;
  const phys = makeCarState(p.x + p.nx * lat, p.y + p.ny * lat, p.heading);
  const fuelLitres = def.isPlayer
    ? setupSummary(setup).fuel.litres
    : (def.pitLap > 0 ? 44 : 58);
  return {
    ...def,
    phys,
    s,
    prevS: s,
    lap: 1,
    sampleHint: 0,
    lateral: lat,
    tyres: makeTyres(def.compound || setupSummary(setup).tyre.compound),
    fuel: makeFuel(fuelLitres),
    nitro: makeNitro(),
    pitState: 'none',
    pitTimer: 0,
    pitServiced: false,
    pitted: false,
    finished: false,
    finishTime: null,
    trackLength: centreline.length,
    progress: 0,
    nitroActive: false,
    targetSpeed: 0,
  };
}

function resetRace() {
  const summary = setupSummary(setup);
  // Grid order: rivals ahead of the player on pace, player starts P6.
  const order = [RIVALS[0], RIVALS[1], RIVALS[2], RIVALS[3], RIVALS[4], PLAYER_DEF];
  cars = order.map((def, i) => makeRacer(def, Math.floor(i / 2), i % 2 === 0 ? -1 : 1));
  player = cars.find((c) => c.isPlayer);
  race.phase = 'countdown';
  race.countdown = 3.4;
  race.time = 0;
  race.rainStartTime = null;
  race.lapStartTime = 0;
  race.currentLap = 1;
  race.lapTimes = [];
  race.bestLap = null;
  race.lastLap = null;
  race.messages = [];
  race.playerFinished = false;
  race.playerFinishTime = null;
  particles = [];
  countdownStep = -1;
  raceMessage(race, `Setup: ${summary.aero.name} · ${summary.tyre.name} tyres · ${summary.fuel.name} fuel`);
  raceMessage(race, 'Rain on lap 2 — watch the grip meter');
}

function placeCarAt(car, s, lap, speed) {
  const p = pointAt(centreline, s);
  const lat = car.lateral || 0;
  car.phys.x = p.x + p.nx * lat;
  car.phys.y = p.y + p.ny * lat;
  car.phys.heading = p.heading;
  car.phys.speed = speed;
  car.s = s;
  car.prevS = s;
  car.lap = lap;
  car.progress = (lap - 1) * centreline.length + s;
}

function startShotMode() {
  if (SHOT === 'garage') {
    race.phase = 'garage';
    return;
  }
  if (SHOT === 'grid') {
    resetRace();
    return;
  }
  if (SHOT === 'race' || SHOT === 'finish') {
    resetRace();
    race.phase = 'racing';
    race.time = SHOT === 'race' ? 96 : 218;
    race.currentLap = SHOT === 'race' ? 2 : 3;
    race.lapStartTime = race.time - (SHOT === 'race' ? 41 : 79);
    race.rainStartTime = race.time - 14;
    race.bestLap = SHOT === 'race' ? 82.441 : 81.234;
    race.lastLap = SHOT === 'race' ? 83.102 : 82.08;
    const L = centreline.length;
    if (SHOT === 'race') {
      placeCarAt(player, L * 0.55, 2, 88);
      placeCarAt(cars[0], L * 0.55 + 130, 2, 92);
      placeCarAt(cars[1], L * 0.55 - 90, 2, 86);
      placeCarAt(cars[2], L * 0.55 + 320, 2, 90);
      placeCarAt(cars[3], L * 0.55 - 260, 2, 84);
      placeCarAt(cars[4], L * 0.55 + 520, 2, 93);
      player.tyres.wear = 0.42;
      player.fuel.litres = 24;
      player.nitro.charges = 2;
      raceMessage(race, '🌧 RAIN — grip 68%, brake earlier', 'weather');
      raceMessage(race, 'VEX pits next lap — you can undercut', 'pit');
    } else {
      placeCarAt(player, L - 300, 3, 96);
      placeCarAt(cars[0], L - 180, 3, 98);
      placeCarAt(cars[1], L - 520, 3, 94);
      placeCarAt(cars[2], L - 700, 3, 90);
      placeCarAt(cars[3], L - 950, 3, 88);
      placeCarAt(cars[4], L - 1200, 3, 86);
      player.tyres.wear = 0.78;
      player.fuel.litres = 8;
      player.nitro.charges = 1;
      raceMessage(race, 'LAST LAP — use your last nitro!', 'pit');
      raceMessage(race, 'Tyres at 22% — hold it together', 'info');
    }
    // Rivals already pitted / on plan.
    cars.forEach((c) => {
      if (!c.isPlayer) c.pitted = c.pitLap > 0;
    });
  }
}

// ── Input ────────────────────────────────────────────────────────────────
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  ensureAudio(synth);
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ' && race.phase === 'racing') {
    if (fireNitro(player.nitro, player.phys.speed)) beep(synth, 1320, 0.08);
  }
  if ((e.key === 'p' || e.key === 'P') && race.phase === 'racing') tryPitIn();
  if (e.key === 'Enter' && race.phase === 'garage') resetRace();
  if ((e.key === 'r' || e.key === 'R') && (race.phase === 'finished' || race.phase === 'racing')) resetRace();
  if ((e.key === 'g' || e.key === 'G') && race.phase !== 'garage') race.phase = 'garage';
});
window.addEventListener('keyup', (e) => {
  keys[e.key.toLowerCase()] = false;
});
canvas.addEventListener('mousemove', (e) => {
  const r = canvas.getBoundingClientRect();
  hover = { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) };
});
canvas.addEventListener('click', (e) => {
  ensureAudio(synth);
  if (race.phase !== 'garage' || !hover) return;
  for (const b of garageButtons) {
    if (hover.x >= b.x && hover.x <= b.x + b.w && hover.y >= b.y && hover.y <= b.y + b.h) {
      if (b.key === 'race') {
        resetRace();
        return;
      }
      setup[b.key] = b.id;
      beep(synth, 660, 0.06);
    }
  }
});

function tryPitIn() {
  if (!player || player.pitState !== 'none' || player.pitted) return;
  const s = player.s;
  if (s > PIT.entryS - 220 && s < PIT.entryS + 40) {
    player.pitState = 'entering';
    raceMessage(race, 'PIT IN — 6.5s: fresh tyres + fuel', 'pit');
  } else {
    raceMessage(race, 'Pit entry is on the start straight', 'pit');
  }
}

/** Auto-drive a car toward a point (used for pit lane + shot-mode player). */
function steerToward(car, tx, ty, throttle) {
  const want = Math.atan2(ty - car.phys.y, tx - car.phys.x);
  let dh = want - car.phys.heading;
  while (dh > Math.PI) dh -= 2 * Math.PI;
  while (dh < -Math.PI) dh += 2 * Math.PI;
  return { throttle, brake: 0, steer: Math.max(-1, Math.min(1, dh * 2.6)), nitroBoost: 0 };
}

function playerInput() {
  // Shot modes drive the player with the same AI as the rivals.
  if (SHOT === 'race' || SHOT === 'finish') {
    const fake = { ...player, skill: 0.99, aggression: 0.85, pitLap: 0 };
    return driveRival(fake, player.phys, {
      centreline, grip: currentGrip(player), tyreGrip: tyreGrip(player.tyres),
      totalLaps: TOTAL_LAPS, trackLength: centreline.length,
    }, 1 / 60);
  }
  const up = keys['w'] || keys['arrowup'];
  const down = keys['s'] || keys['arrowdown'];
  const left = keys['a'] || keys['arrowleft'];
  const right = keys['d'] || keys['arrowright'];
  return {
    throttle: up ? 1 : 0,
    brake: down ? 1 : 0,
    steer: (left ? -1 : 0) + (right ? 1 : 0),
    nitroBoost: 0,
  };
}

function currentGrip(car) {
  const weather = weatherAt(race.currentLap, race.time, race.rainStartTime ?? Infinity);
  if (car.phys.offTrack) return offTrackGrip(weather);
  const aero = setupSummary(setup).aero.gripBonus;
  return gripAt(car.s, car.lateral, race.currentLap, weather, race.currentLap - 1, centreline.length) * (1 + aero);
}

function pitDrive(car, dt) {
  const s = car.s;
  if (car.pitState === 'entering') {
    const target = pointAt(centreline, s + 70);
    const px = target.x + target.nx * PIT.offset;
    const py = target.y + target.ny * PIT.offset;
    const input = steerToward(car, px, py, car.phys.speed > PIT.speedLimit ? 0 : 0.45);
    if (car.phys.speed > PIT.speedLimit) input.brake = 1;
    if (s >= PIT.boxS - 24 && s < PIT.boxS + 24 && car.phys.speed < 14) {
      car.pitState = 'in-pit';
      car.pitTimer = 6.5;
    }
    return input;
  }
  if (car.pitState === 'in-pit') {
    car.pitTimer -= dt;
    if (car.pitTimer <= 0) {
      car.pitState = 'exiting';
      car.pitted = true;
      freshTyres(car.tyres);
      refuel(car.fuel);
      if (car.isPlayer) raceMessage(race, 'Fresh tyres + full fuel — GO GO GO', 'pit');
    }
    return { throttle: 0, brake: 1, steer: 0, nitroBoost: 0 };
  }
  // exiting
  if (s > PIT.exitS) car.pitState = 'none';
  const target = pointAt(centreline, s + 90);
  return steerToward(car, target.x, target.y, 0.55);
}

function stepRace(dt) {
  race.time += dt;
  const weather = weatherAt(race.currentLap, race.time, race.rainStartTime ?? Infinity);
  const aero = setupSummary(setup).aero;

  for (const car of cars) {
    if (car.finished) continue;
    const phys = car.phys;
    // Locate on track.
    const near = nearestSample(centreline, phys.x, phys.y, car.sampleHint || 0);
    car.sampleHint = near.index;
    car.prevS = car.s;
    car.s = near.sample.s;
    car.lateral = near.lateral;
    phys.offTrack = Math.abs(near.lateral) > TRACK_WIDTH / 2 + 6;
    // Lap crossing.
    const delta = car.s - car.prevS;
    if (delta < -centreline.length / 2) {
      const t = crossLine(race, car, race.time);
      if (car.isPlayer) raceMessage(race, `LAP ${car.lap - 1} — ${formatLapTime(t)}`, 'info');
    } else if (delta > centreline.length / 2 && car.lap > 1) {
      car.lap -= 1;
    }
    car.progress = (car.lap - 1) * centreline.length + car.s;

    // Input.
    let input;
    if (car.isPlayer) {
      if (car.pitState !== 'none') input = pitDrive(car, dt);
      else input = playerInput();
    } else {
      const rivalEnv = {
        centreline, grip: currentGrip(car), tyreGrip: tyreGrip(car.tyres),
        totalLaps: TOTAL_LAPS, trackLength: centreline.length,
      };
      input = driveRival(car, phys, rivalEnv, dt);
      if (car.pitState === 'exiting' && !car.pitServiced) {
        // driveRival flipped in-pit -> exiting; service the car once.
        car.pitServiced = true;
        freshTyres(car.tyres);
        refuel(car.fuel);
      }
    }

    // Fuel empty: no throttle.
    if (car.fuel.litres <= 0.01) {
      input = { ...input, throttle: 0 };
      if (car.isPlayer && race.time % 1 < dt) raceMessage(race, 'OUT OF FUEL — coast to the pits!', 'pit');
    }

    // Nitro.
    const boost = car.isPlayer ? nitroStep(car.nitro, dt) : (input.nitroBoost ? nitroStep(car.nitro, dt) : 0);
    car.nitroActive = boost === 1;
    const env = {
      grip: currentGrip(car),
      weightKg: 720 + fuelWeightKg(car.fuel),
      tyreGrip: tyreGrip(car.tyres),
      speedCap: 132 + aero.topSpeed * 0.55,
    };
    stepCar(phys, { ...input, nitroBoost: boost }, env, dt);
    car.speed = phys.speed;

    // Wear + fuel.
    wearStep(car.tyres, { sliding: !!phys.sliding, brake: input.brake, throttle: input.throttle, offTrack: phys.offTrack, dt });
    fuelStep(car.fuel, { throttle: input.throttle, dt });
    if (car.isPlayer && phys.sliding) {
      particles.push(
        { x: phys.x - Math.cos(phys.heading) * 18, y: phys.y - Math.sin(phys.heading) * 18, life: 1.6, maxLife: 1.6, size: 5 },
      );
      if (particles.length > 320) particles.splice(0, particles.length - 320);
    }

    // Finish.
    if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = race.time;
      if (car.isPlayer) {
        race.playerFinished = true;
        race.playerFinishTime = race.time;
        finishShownAt = race.time;
        raceMessage(race, '🏁 FINISH — what a race', 'info');
        beep(synth, 1046, 0.3);
      }
    }
  }

  // Particles age.
  for (const p of particles) p.life -= dt;
  particles = particles.filter((p) => p.life > 0);

  // Positions.
  const standings = computePositions(cars);
  race.positions = standings;

  // Warnings: low fuel / dead tyres, once per lap-ish.
  if (player.fuel.litres < 6 && !player._lowFuelWarned) {
    player._lowFuelWarned = true;
    raceMessage(race, '⚠ FUEL LOW — pit now or coast', 'pit');
  }
  if (player.tyres.wear > 0.85 && !player._tyreWarned) {
    player._tyreWarned = true;
    raceMessage(race, '⚠ TYRES DEAD — pit for fresh rubber', 'pit');
  }

  if (race.playerFinished && race.phase === 'racing' && race.time - finishShownAt > 1.4) {
    race.phase = 'finished';
  }
  updateAudio(synth, { speed: player.phys.speed, sliding: !!player.phys.sliding, racing: race.phase === 'racing' });
}

function nextBrakeZone() {
  if (!player) return null;
  const L = centreline.length;
  let best = null;
  let bestDist = Infinity;
  for (const z of brakeZones) {
    const d = (z.s - player.s + L) % L;
    if (d < bestDist) {
      bestDist = d;
      best = z;
    }
  }
  if (!best || bestDist > 720) return null;
  const sector = ['Sunrise Straight', 'Kink', 'Hairpin', 'Esses', 'Downhill'][Math.min(4, Math.floor((best.cornerS / L) * 5))];
  return { dist: Math.round(bestDist), entrySpeed: best.entrySpeed, name: sector };
}

function render() {
  ctx.clearRect(0, 0, W, H);
  if (race.phase === 'garage') {
    garageButtons = drawGarage(ctx, W, H, setup, hover);
    return;
  }
  // Camera follows the player.
  const targetScale = 0.62 - Math.min(0.07, Math.abs(player.phys.speed) * 0.00045);
  scale += (targetScale - scale) * 0.08;
  camX += (player.phys.x - camX) * 0.12;
  camY += (player.phys.y - camY) * 0.12;
  const weather = weatherAt(race.currentLap, race.time, race.rainStartTime ?? Infinity);
  drawWorld(ctx, { camX, camY, scale, width: W, height: H }, {
    centreline, brakeZones, cars, weather, particles, race, time: race.time,
  });
  drawSpeedLines(ctx, { width: W, height: H }, Math.abs(player.phys.speed));

  if (race.phase === 'countdown') {
    const step = Math.max(0, Math.min(3, 3 - Math.floor(race.countdown)));
    drawCountdown(ctx, W, H, race.countdown <= 0.4 ? 3 : step);
  } else {
    const standings = race.positions.length ? race.positions : computePositions(cars);
    const pos = standings.findIndex((s) => s.car.isPlayer) + 1;
    const ahead = standings[pos - 2];
    const behind = standings[pos];
    const hud = {
      race,
      player,
      rivals: cars.filter((c) => !c.isPlayer),
      weather,
      gripNow: currentGrip(player),
      brakeNext: race.phase === 'finished' ? null : nextBrakeZone(),
      miniMap: centreline,
      position: pos,
      gapAhead: ahead ? gapTo(ahead.car, player).label : 'LEADER',
      gapBehind: behind ? gapTo(player, behind.car).label : '—',
      fuelHint: fuelAdvice(player.fuel, TOTAL_LAPS - player.lap + 1),
      tyreHint: tyreAdvice(player.tyres),
      nitroHint: nitroAdvice(player.nitro, player.lap, TOTAL_LAPS),
      pitPrompt:
        race.phase === 'finished'
          ? null
          : player.pitState !== 'none'
            ? `PITTING… ${player.pitState === 'in-pit' ? `service ${player.pitTimer.toFixed(1)}s` : 'to the box'}`
            : player.s > PIT.entryS - 220 && player.s < PIT.entryS + 40 && !player.pitted
              ? 'PIT ENTRY AHEAD — press P: 6.5s for fresh tyres + full fuel'
              : null,
    };
    drawHud(ctx, W, H, hud);
  }

  if (race.phase === 'finished') {
    const standings = computePositions(cars);
    drawResults(ctx, W, H, race, standings, player);
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
  lastTime = now;
  if (race.phase === 'countdown') {
    race.countdown -= dt;
    const step = Math.ceil(race.countdown);
    if (step !== countdownStep) {
      countdownStep = step;
      if (step > 0) beep(synth, 440, 0.1);
    }
    if (race.countdown <= 0) {
      race.phase = 'racing';
      race.time = 0;
      race.lapStartTime = 0;
      beep(synth, 880, 0.35);
      raceMessage(race, 'GO GO GO — lights out!', 'info');
    }
  } else if (race.phase === 'racing') {
    stepRace(dt);
  }
  render();
  // Expose state for the screenshot / smoke scripts.
  window.__apex = {
    phase: race.phase,
    playerFinished: race.playerFinished,
    lap: player ? player.lap : 1,
    position: race.positions.length ? race.positions.findIndex((s) => s.car.isPlayer) + 1 : 0,
    speedKmh: player ? Math.round(speedKmh(player.phys.speed)) : 0,
    time: race.time,
  };
  requestAnimationFrame(frame);
}

// ── Boot ─────────────────────────────────────────────────────────────────
if (SHOT) {
  // Screenshot mode: the canvas fills the whole 1280x800 frame, no DOM help line.
  const help = document.querySelector('.help');
  if (help) help.style.display = 'none';
  canvas.style.width = '1280px';
  canvas.style.height = '800px';
  startShotMode();
  // Shot modes skip the garage; the loop still renders + drives.
  if (SHOT === 'garage') race.phase = 'garage';
} else {
  race.phase = 'garage';
}
requestAnimationFrame(frame);
