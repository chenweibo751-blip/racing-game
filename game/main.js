// main.js — APEX GRIP: bootstrap, game loop, input, race flow and camera.
// The game: 3 laps of the Meridian Ring, 6 cars, rain on lap 2, and a pit
// call you have to make: fuel is weight, tyres wear, nitro is finite.

import { buildCentreline, buildBrakeZones, pointAt, nearestSample, PIT, TRACK_WIDTH, CONTROL_POINTS, SECTOR_NAMES } from './track/circuit.js';
import { weatherAt, gripAt, offTrackGrip, GRIP } from './track/grip.js';
import { makeCarState, stepCar, speedKmh, gearFor } from './car/physics.js';
import { makeTyres, wearStep, tyreGrip, tyreLife, freshTyres } from './car/tyres.js';
import { makeFuel, fuelStep, fuelWeightKg, refuel, FUEL } from './car/fuel.js';
import { makeNitro, fireNitro, nitroStep, NITRO } from './car/nitro.js';
import { RIVALS, makeRival, driveRival } from './race/rivals.js';
import { makeRaceState, computePositions, carProgress, gapToLeader, crossLine, formatLapTime, raceMessage, TOTAL_LAPS } from './race/pitwall.js';
import { rateCorner, makeCornerTally, recordCorner } from './race/corner.js';
import { defaultSetup, setupSummary, SETUPS } from './race/garage.js';
import { drawWorld, drawSpeedLines, screenPos } from './render/trackview.js';
import { loadCarSprites } from './render/sprites.js';
import { drawCockpit } from './render/cockpit.js';
import { buildEnvironment } from './render/environment.js';
import { drawHud, drawCountdown, drawGridLineup } from './ui/hud.js';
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

// Cameras (ROUND 5): overview = the whole circuit on one screen,
// chase = P3 behind the player's car, cockpit = P1 first person.
// C cycles them during a race; ?cam= picks one for a screenshot.
const CAM_ORDER = ['overview', 'chase', 'cockpit'];
let camMode = CAM_ORDER.includes(params.get('cam')) ? params.get('cam') : 'overview';

/** Photorealistic textures: { cars: [6 images], grassPattern,
 *  asphaltPattern }. Null entries fall back to flat colours / vector
 *  cars, so the game never blocks on an asset. */
let assets = null;

async function loadAssets() {
  const loadImage = (src) =>
    new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error(`${src} failed to load`));
      im.src = src;
    });
  const cars = await loadCarSprites();
  const grass = await loadImage('assets/grass-tile.png');
  const asphalt = await loadImage('assets/asphalt-tile.png');
  // Pattern tiles: scale the 512px source down to cover 384 world units,
  // so the grain reads at track scale without the motif repeating huge.
  const mkTile = (img, cover) => {
    const c = document.createElement('canvas');
    c.width = c.height = cover;
    c.getContext('2d').drawImage(img, 0, 0, cover, cover);
    return c;
  };
  return {
    cars,
    grassPattern: ctx.createPattern(mkTile(grass, 384), 'repeat'),
    asphaltPattern: ctx.createPattern(mkTile(asphalt, 384), 'repeat'),
  };
}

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
let overviewCam = null; // full-track overview, computed once (see frameOverview)
let garageButtons = [];
let hover = null;
let keys = {};
let lastTime = performance.now();
let finishShownAt = 0;
let countdownStep = -1;

const PLAYER_DEF = {
  name: 'YOU', number: 1, colour: '#ffd32a', helmet: '#e84118',
  skill: 1.0, aggression: 0.85, pitLap: 0, isPlayer: true,
  pace: { top: 132, grip: 1.0, accel: 1.0, wear: 1.0 },
};

function makeRacer(def, row, side) {
  // A real starting grid: two columns, 130 units between rows (the cars
  // are 96 long) and 110 across (64 wide) — no car or number plate can
  // overlap the car next to it.
  const s = (centreline.length - 90 - row * 130) % centreline.length;
  const p = pointAt(centreline, s);
  const lat = side * 55;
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
  race.cornerTally = makeCornerTally();
  race.lastCorner = null;
  race.cornerToastAt = -10;
  race.ratedCorners = new Set();
  race.floaters = [];
  race.autoPit = false;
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
    if (SHOT === 'race') {
      // Mid-race snapshot: the staged clock and lap times are part of
      // this shot's setup, and the rivals are already on their plans.
      race.time = 96;
      race.currentLap = 2;
      race.lapStartTime = race.time - 41;
      race.rainStartTime = race.time - 14;
      race.bestLap = 82.441;
      race.lastLap = 83.102;
      // Start straight: fast, so the cover shows speed lines; the pack
      // is a train down the straight — gaps of ~0.9s, the whole field
      // inside ~4.5s — spread across the track width and along it, so
      // the cars read instead of piling up. (Round 3's 60-unit gaps put
      // the cars on top of each other and their tags in one pile.)
      // Order by pace: KAI leads.
      const spots = [
        { car: cars[1], ds: 300, lat: -45, speed: 128 }, // KAI P1
        { car: cars[0], ds: 180, lat: 45, speed: 126 }, // VEX P2
        { car: cars[3], ds: 60, lat: -15, speed: 124 }, // ORO P3
        { car: player, ds: -60, lat: 15, speed: 122 }, // YOU P4
        { car: cars[2], ds: -180, lat: -45, speed: 120 }, // MIRA P5
        { car: cars[4], ds: -300, lat: 45, speed: 118 }, // JUNO P6
      ];
      for (const sp of spots) {
        sp.car.lateral = sp.lat;
        placeCarAt(sp.car, 500 + sp.ds, 2, sp.speed);
      }
      player.tyres.wear = 0.42;
      player.fuel.litres = 24;
      player.nitro.charges = 2;
      raceMessage(race, '🌧 RAIN — grip 68%, brake earlier', 'weather');
      raceMessage(race, 'VEX pits next lap — you can undercut', 'pit');
      // Rivals already pitted / on plan (race shot only).
      cars.forEach((c) => {
        if (!c.isPlayer) c.pitted = c.pitLap > 0;
      });
    } else {
      // Finish shot: run a REAL full race, fast-forwarded at 60 Hz
      // steps inside the boot, so the braking tally, finish times and
      // gaps are genuinely earned. The player pits on lap 2 (a 42L tank
      // cannot cover 3 flat-out laps) — the stop is part of the race.
      // Clock and lap times start at zero here: nothing staged.
      race.time = 0;
      race.currentLap = 1;
      race.lapStartTime = 0;
      race.rainStartTime = null;
      race.bestLap = null;
      race.lastLap = null;
      race.autoPit = true;
      race.phase = 'racing';
      let guard = 0;
      while (race.phase !== 'finished' && guard++ < 40000) stepRace(1 / 60);
      race.stagedFinish = race.phase !== 'finished';
      // No staged messages here: the pit-wall panel shows what the real
      // race actually radioed (laps, pit stop, finish).
    }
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
  // C cycles the camera: overview → chase → cockpit. Works during the
  // race and the countdown; the garage and the results screen are
  // full-screen and do not need a camera.
  if ((e.key === 'c' || e.key === 'C') && (race.phase === 'racing' || race.phase === 'countdown')) {
    camMode = CAM_ORDER[(CAM_ORDER.indexOf(camMode) + 1) % CAM_ORDER.length];
  }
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
    raceMessage(race, 'PIT IN — fresh tyres + fuel', 'pit');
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
    const fake = { ...player, skill: 1.0, aggression: 0.85, pitLap: 0 };
    return driveRival(fake, player.phys, {
      centreline, grip: currentGrip(player), tyreGrip: tyreGrip(player.tyres),
      totalLaps: TOTAL_LAPS, trackLength: centreline.length, brakeZones,
      topSpeed: 132 + setupSummary(setup).aero.topSpeed * 0.55,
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
    const distToBox = (PIT.boxS - s + centreline.length) % centreline.length;
    // Creep into the box: hold ~16 units/s over the last 70 units, so
    // the car is slow enough to stop inside the box window. (Before this
    // fix the car sailed past the box at ~40 and never pitted at all.)
    let input;
    if (distToBox < 50) {
      input = steerToward(car, px, py, car.phys.speed < 16 ? 0.35 : 0);
      input.brake = car.phys.speed > 17 ? 1 : 0;
    } else {
      input = steerToward(car, px, py, car.phys.speed > PIT.speedLimit ? 0 : 0.45);
      if (car.phys.speed > PIT.speedLimit) input.brake = 1;
    }
    if (s >= PIT.boxS - 30 && s < PIT.boxS + 30 && car.phys.speed < 18) {
      car.pitState = 'in-pit';
      car.pitTimer = 1.5; // quick service: a stop costs the entry + exit, not the service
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
  // Prune stale corner-rating floaters.
  if (race.floaters) race.floaters = race.floaters.filter((f) => race.time - f.born < 2.5);
  // Slipstream: a car tucked within 150 units behind another car, on a
  // similar line, drafts it — +8 top speed and a stronger pull.
  for (const car of cars) {
    car.drafting = false;
    for (const other of cars) {
      if (other === car) continue;
      const ahead = carProgress(other) - carProgress(car);
      if (ahead > 0 && ahead <= 150 && Math.abs((other.lateral || 0) - (car.lateral || 0)) < 60) {
        car.drafting = true;
        break;
      }
    }
  }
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
      if (car.isPlayer && t !== null) raceMessage(race, `LAP ${car.lap - 1} — ${formatLapTime(t)}`, 'info');
    } else if (delta > centreline.length / 2 && car.lap > 1) {
      car.lap -= 1;
    }
    car.progress = (car.lap - 1) * centreline.length + car.s;

    // Corner-entry braking rating (player only, once per corner per lap):
    // the moment the car reaches a corner's entry, its speed is the entry
    // speed — brake early and it is PERFECT, come in too hot and it is LATE.
    // Lap 1 is the grid stub (the car launches from the grid 350 units
    // before the line, straight through the last corners at launch speed),
    // so it is not rated: those entries are not real corners.
    if (car.isPlayer && car.lap >= 2) {
      for (let zi = 0; zi < brakeZones.length; zi++) {
        const z = brakeZones[zi];
        const key = `${car.lap}:${zi}`;
        if (race.ratedCorners.has(key)) continue;
        const dPrev = (z.cornerS - car.prevS + centreline.length) % centreline.length;
        const dNow = (car.s - car.prevS + centreline.length) % centreline.length;
        if (dPrev < dNow && dPrev < centreline.length / 2) {
          race.ratedCorners.add(key);
          const entryKmh = Math.round(speedKmh(phys.speed));
          const rating = rateCorner(entryKmh, z.entrySpeed);
          recordCorner(race.cornerTally, rating);
          const name = SECTOR_NAMES[Math.min(4, Math.floor((z.cornerS / centreline.length) * 5))];
          race.lastCorner = { name, rating, speed: entryKmh, target: z.entrySpeed };
          race.cornerToastAt = race.time;
          // Floating rating at the car, so the verdict is visible on the
          // track the moment it happens, not only in the HUD toast.
          race.floaters.push({
            x: player.phys.x, y: player.phys.y - 100,
            text: `${rating} — ${name} · in ${entryKmh} km/h (target ${z.entrySpeed})`,
            rating, born: race.time,
          });
          if (race.floaters.length > 12) race.floaters.shift();
        }
      }
    }

    // Input.
    let input;
    if (car.isPlayer) {
      // Shot-mode auto pit: in the fast-forwarded finish race the player
      // pits on lap 2 — a 42L tank cannot cover 3 flat-out laps.
      if (race.autoPit && car.lap === 2 && !car.pitted && car.pitState === 'none'
        && car.s > PIT.entryS - 220 && car.s < PIT.entryS + 40) {
        car.pitState = 'entering';
      }
      if (car.pitState !== 'none') input = pitDrive(car, dt);
      else input = playerInput();
      // The HUD's throttle/brake bars read these — in shot mode the AI
      // drives, so copy its inputs here instead of leaving them at zero.
      // The cockpit wheel turns with the steering input too.
      car.throttle = input.throttle || 0;
      car.brake = input.brake || 0;
      car.steer = input.steer || 0;
    } else {
      const rivalEnv = {
        centreline, grip: currentGrip(car) * (car.pace ? car.pace.grip : 1), tyreGrip: tyreGrip(car.tyres),
        totalLaps: TOTAL_LAPS, trackLength: centreline.length, brakeZones, topSpeed: car.pace ? car.pace.top : 132,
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
    // Each car plays differently: its own top speed, corner grip, engine
    // and tyre-wear rate — not just a different colour.
    const pace = car.pace || { top: 132, grip: 1, accel: 1, wear: 1 };
    const env = {
      grip: currentGrip(car) * pace.grip,
      weightKg: 720 + fuelWeightKg(car.fuel),
      tyreGrip: tyreGrip(car.tyres),
      speedCap: (car.isPlayer ? 132 + aero.topSpeed * 0.55 : pace.top) + (car.drafting ? 8 : 0),
      accel: pace.accel,
      draft: !!car.drafting,
    };
    stepCar(phys, { ...input, nitroBoost: boost }, env, dt);
    car.speed = phys.speed;

    // Wear + fuel.
    wearStep(car.tyres, { sliding: !!phys.sliding, brake: input.brake, throttle: input.throttle, offTrack: phys.offTrack, dt, wearMul: pace.wear, slide: phys.slide });
    fuelStep(car.fuel, { throttle: input.throttle, dt });
    if (car.isPlayer && phys.sliding) {
      // Drift: thick white smoke plus two black tyre marks laid at the
      // rear wheels, so a drift reads without sound.
      const hx = Math.cos(phys.heading);
      const hy = Math.sin(phys.heading);
      const px = -hy;
      const py = hx;
      for (const side of [-1, 1]) {
        particles.push(
          { x: phys.x - hx * 26 + px * side * 14, y: phys.y - hy * 26 + py * side * 14, life: 1.2, maxLife: 1.2, size: 12, kind: 'smoke' },
        );
        particles.push(
          { x: phys.x - hx * 24 + px * side * 14, y: phys.y - hy * 24 + py * side * 14, life: 5, maxLife: 5, size: 6 },
        );
      }
      if (particles.length > 320) particles.splice(0, particles.length - 320);
    }
    // Hard braking: blue-grey smoke off the front wheels.
    if (car.isPlayer && input.brake > 0.7 && Math.abs(phys.speed) > 40) {
      const hx = Math.cos(phys.heading);
      const hy = Math.sin(phys.heading);
      const px = -hy;
      const py = hx;
      for (const side of [-1, 1]) {
        particles.push(
          { x: phys.x + hx * 24 + px * side * 14, y: phys.y + hy * 24 + py * side * 14, life: 0.7, maxLife: 0.7, size: 8, kind: 'brake' },
        );
      }
      if (particles.length > 320) particles.splice(0, particles.length - 320);
    }
    // Off-track scrape: sparks where the car drags.
    if (car.isPlayer && phys.offTrack && Math.random() < 0.5) {
      particles.push(
        { x: phys.x + (Math.random() - 0.5) * 30, y: phys.y + (Math.random() - 0.5) * 30, life: 0.5, maxLife: 0.5, size: 4, kind: 'spark' },
      );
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

  // The results screen appears only once every car has a real finish
  // time — never while the last cars are still on track with a gap
  // label in place of a time. (Before this, the screen appeared 1.4s
  // after the player finished, so P6 showed a "+0.7s" gap as its TIME
  // and the field-spread line had nothing to compute from.)
  if (race.playerFinished && race.phase === 'racing' && race.time - finishShownAt > 1.4 && cars.every((c) => c.finished)) {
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
  // World units are ~0.55 m, so convert the distance to real metres.
  return { dist: Math.round(bestDist * 0.55), entrySpeed: best.entrySpeed, name: sector };
}

/** Full-track overview camera (ROUND 3): the whole Meridian Ring on one
 *  screen, all six cars visible — no follow-cam, no shake. Fits the
 *  track (centreline + runoff + brake boards) and the west grandstand
 *  into the safe area: full width, and below the top HUD panels and
 *  the transient line (y0 = 150), down to the bottom edge. Computed
 *  once from the real layout, so it stays right if the track moves. */
function frameOverview() {
  const env = buildEnvironment(centreline, brakeZones);
  const gs = env.grandstand;
  const cos = Math.cos(gs.rot);
  const sin = Math.sin(gs.rot);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const expand = TRACK_WIDTH / 2 + 90; // runoff ring + brake boards
  for (const p of centreline.samples) {
    minX = Math.min(minX, p.x - expand);
    maxX = Math.max(maxX, p.x + expand);
    minY = Math.min(minY, p.y - expand);
    maxY = Math.max(maxY, p.y + expand);
  }
  // Grandstand corners (rotated rect) + floodlight masts above its roof.
  for (const [dx, dy] of [[-gs.w / 2, -gs.h / 2], [gs.w / 2, -gs.h / 2], [gs.w / 2, gs.h / 2], [-gs.w / 2, gs.h / 2]]) {
    const x = gs.x + dx * cos - dy * sin;
    const y = gs.y + dx * sin + dy * cos;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  minY = Math.min(minY, gs.y - gs.h / 2 - 40);
  const safe = { x0: 16, x1: W - 16, y0: 150, y1: 700 };
  // y1 = 700, not the bottom edge: the diagnosis strip (top 712) and the
  // mini-map (top 656) sit at the bottom, and a corner note at the
  // bottom of the track — C4 — was half-buried under the strip.
  const s = Math.min((safe.x1 - safe.x0) / (maxX - minX), (safe.y1 - safe.y0) / (maxY - minY));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  // The bbox centre must land on the safe area's centre on screen.
  return {
    x: cx - ((safe.x0 + safe.x1) / 2 - W / 2) / s,
    y: cy - ((safe.y0 + safe.y1) / 2 - H / 2) / s,
    scale: s,
  };
}


/** Number-tag keep-out rects for the chase and cockpit views, so a tag
 *  never sits on a HUD panel. Overview uses the defaults in trackview. */
function tagKeepOut() {
  if (camMode === 'chase') {
    return [
      { x: W / 2 - 190, y: 12, w: 380, h: 64 }, // top-centre panel
      { x: W / 2 - 260, y: 84, w: 520, h: 36 }, // transient line
      { x: W - 262, y: 12, w: 250, h: 196 }, // positions tower
      { x: 12, y: H - 132, w: 180, h: 120 }, // mini-map
      { x: W - 262, y: H - 110, w: 250, h: 98 }, // big speed
      { x: W / 2 - 280, y: H - 88, w: 560, h: 76 }, // diagnosis strip
    ];
  }
  // Cockpit: the dashboard band is a keep-out too, and during the
  // countdown the start lights are.
  const out = [
    { x: W / 2 - 190, y: 12, w: 380, h: 64 }, // top-centre panel
    { x: W / 2 - 260, y: 84, w: 520, h: 36 }, // transient line
    { x: W - 232, y: 12, w: 220, h: 196 }, // positions tower
    { x: 12, y: 12, w: 170, h: 110 }, // mini-map
    { x: W / 2 - 260, y: 346, w: 460, h: 130 }, // digital cluster (RPM + speed + gear)
    { x: W / 2 - 300, y: 470, w: 600, h: 34 }, // diagnosis line
    { x: 0, y: 512, w: W, h: 288 }, // dashboard band
  ];
  if (race.phase === 'countdown') out.push({ x: W / 2 - 140, y: 278, w: 280, h: 192 });
  return out;
}

function render() {
  ctx.clearRect(0, 0, W, H);
  if (race.phase === 'garage') {
    garageButtons = drawGarage(ctx, W, H, setup, hover, {
      centreline,
      heroImg: assets && assets.cars ? assets.cars[0] : null,
    });
    return;
  }
  // ── Camera (ROUND 5): three views, one race ──────────────────────────
  // overview: the whole Meridian Ring on one screen, all six cars
  // visible. chase (P3): behind the player's car, road and rivals ahead,
  // the player low-centre. cockpit (P1): from just ahead of the nose,
  // the player car hidden — you are sitting in it.
  let view;
  if (camMode === 'overview') {
    if (!overviewCam) overviewCam = frameOverview();
    view = { camX: overviewCam.x, camY: overviewCam.y, scale: overviewCam.scale, width: W, height: H, rot: 0 };
  } else if (camMode === 'chase') {
    view = {
      camX: player.phys.x,
      camY: player.phys.y,
      scale: 0.72,
      width: W,
      height: H,
      rot: -Math.PI / 2 - player.phys.heading,
      ox: W / 2,
      oy: H * 0.62,
    };
  } else {
    const fx = player.phys.x + Math.cos(player.phys.heading) * 230;
    const fy = player.phys.y + Math.sin(player.phys.heading) * 230;
    view = {
      camX: fx,
      camY: fy,
      scale: 1.02,
      width: W,
      height: H,
      rot: -Math.PI / 2 - player.phys.heading,
      ox: W / 2,
      oy: H * 0.30,
    };
  }
  const weather = weatherAt(race.currentLap, race.time, race.rainStartTime ?? Infinity);
  drawWorld(ctx, view, {
    centreline,
    brakeZones,
    cars,
    weather,
    particles,
    race,
    time: race.time,
    textures: assets,
    keepOut: camMode === 'overview' ? undefined : tagKeepOut(),
    hidePlayer: camMode === 'cockpit',
    // Close cameras hide the pit-lane / S-F words: at the frame edge
    // the gantry and the parked cars cut them in half.
    hideLabels: camMode !== 'overview',
  });
  // Speed lines radiate from the player car — in cockpit the player is
  // off-screen, so they radiate from the road ahead instead.
  const psp = screenPos(view, player.phys.x, player.phys.y);
  drawSpeedLines(
    ctx,
    { width: W, height: H },
    Math.abs(player.phys.speed),
    camMode === 'cockpit' ? W / 2 : psp.x,
    camMode === 'cockpit' ? 300 : psp.y,
  );
  // Cockpit overlay: the dashboard is drawn before the HUD so the HUD
  // panels sit on top of the windscreen pillars.
  if (camMode === 'cockpit' && race.phase !== 'finished') {
    const kmh = speedKmh(player.phys.speed);
    drawCockpit(ctx, W, H, {
      speedKmh: kmh,
      gear: gearFor(player.phys.speed),
      rpm01: ((kmh % 45) / 45) * 0.85 + 0.15,
      steer: player.steer || 0,
      nitro: player.nitro.charges,
      fuelL: player.fuel.litres,
      tyrePct: tyreLife(player.tyres),
    });
  }

  if (race.phase === 'countdown') {
    const step = Math.max(0, Math.min(3, 3 - Math.floor(race.countdown)));
    // In the grid shot the lights stay readable but the track shows
    // through, so the start still feels like a start and the grid reads.
    // In cockpit the lights sit higher, above the dashboard.
    drawCountdown(
      ctx,
      W,
      H,
      race.countdown <= 0.4 ? 3 : step,
      SHOT === 'grid' ? 1 : 0,
      camMode === 'cockpit' ? { lightsY: 296, numY: 356 } : {},
    );
    if (SHOT === 'grid' && camMode === 'overview') drawGridLineup(ctx, W, H, cars);
  } else {
    const standings = race.positions.length ? race.positions : computePositions(cars);
    const pos = standings.findIndex((s) => s.car.isPlayer) + 1;
    const hud = {
      race,
      player,
      rivals: cars.filter((c) => !c.isPlayer),
      weather,
      gripNow: currentGrip(player),
      brakeNext: race.phase === 'finished' ? null : nextBrakeZone(),
      miniMap: centreline,
      position: pos,
      standings,
      sectorName: SECTOR_NAMES[Math.min(4, Math.floor((player.s / centreline.length) * 5))],
      lapTime: Math.max(0, race.time - race.lapStartTime),
      cornerToast:
        race.lastCorner && race.time - race.cornerToastAt < 3.5 ? race.lastCorner : null,
      pitPrompt:
        race.phase === 'finished'
          ? null
          : player.pitState !== 'none'
            ? `PITTING… ${player.pitState === 'in-pit' ? `service ${player.pitTimer.toFixed(1)}s` : 'to the box'}`
            : player.s > PIT.entryS - 220 && player.s < PIT.entryS + 40 && !player.pitted
              ? 'PIT ENTRY AHEAD — press P: fresh tyres + full fuel'
              : null,
    };
    drawHud(ctx, W, H, hud, camMode);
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
      // Launch wheelspin: every car leaves smoke at the lights.
      for (const c of cars) {
        for (let i = 0; i < 3; i++) {
          particles.push({
            x: c.phys.x - Math.cos(c.phys.heading) * 26 + (Math.random() - 0.5) * 16,
            y: c.phys.y - Math.sin(c.phys.heading) * 26 + (Math.random() - 0.5) * 16,
            life: 0.8, maxLife: 0.8, size: 10, kind: 'smoke',
          });
        }
      }
    }
  } else if (race.phase === 'racing') {
    stepRace(dt);
  }
  render();
  // Expose state for the screenshot / smoke scripts.
  window.__apex = {
    phase: race.phase,
    cam: camMode,
    playerFinished: race.playerFinished,
    lap: player ? player.lap : 1,
    position: race.positions.length ? race.positions.findIndex((s) => s.car.isPlayer) + 1 : 0,
    speedKmh: player ? Math.round(speedKmh(player.phys.speed)) : 0,
    time: race.time,
    fuel: player ? +player.fuel.litres.toFixed(1) : 0,
    pitState: player ? player.pitState : '',
    pitted: player ? !!player.pitted : false,
    s: player ? Math.round(player.s) : 0,
    tally: race.cornerTally ? { ...race.cornerTally } : null,
    stagedFinish: !!race.stagedFinish,
    lapTimes: race.lapTimes ? race.lapTimes.map((t) => +t.toFixed(1)) : [],
    wear: player ? +player.tyres.wear.toFixed(2) : 0,
    tyreGrip: player ? +tyreGrip(player.tyres).toFixed(2) : 0,
    // Diagnostic: car positions, to check the on-screen order against
    // the tower (a car ahead on the road must rank ahead in the tower).
    cars: cars.map((c) => ({
      name: c.name,
      number: c.number,
      x: Math.round(c.phys.x),
      y: Math.round(c.phys.y),
      s: Math.round(c.s),
      heading: +c.phys.heading.toFixed(2),
      progress: Math.round(c.progress || 0),
    })),
    // Diagnostic: full classification for balance measurement (finish
    // times are real race results, not staged numbers).
    results: (race.positions.length ? race.positions : computePositions(cars)).map((s) => ({
      pos: s.pos,
      name: s.car.name,
      number: s.car.number,
      finishTime: s.car.finishTime === null ? null : +s.car.finishTime.toFixed(3),
      // Seconds behind the leader: a real finish gap when finished, the
      // live leader-gap when the race froze before this car finished.
      gapS: s.car.finishTime !== null && race.positions.length && race.positions[0].car.finishTime !== null
        ? +(s.car.finishTime - race.positions[0].car.finishTime).toFixed(3)
        : +gapToLeader(race.positions.length ? race.positions[0].car : s.car, s.car).gapSeconds.toFixed(3),
      pitted: !!s.car.pitted,
      compound: s.car.tyres.compound.name,
      wear: +s.car.tyres.wear.toFixed(2),
      fuel: +s.car.fuel.litres.toFixed(1),
    })),
  };
  requestAnimationFrame(frame);
}

// ── Boot ─────────────────────────────────────────────────────────────────
// Diagnostic stepper for the balance harness: if the race phase ever
// flips to 'finished' while a car is still on track, this lets the
// harness keep stepping until every car has a real finish time, so the
// P1→P6 spread is measured from true finish times, not gap labels.
// (The results screen itself now waits for all six to finish, so in
// normal runs this is a no-op safety net.)
window.__apexStep = (dt) => {
  if (race.phase !== 'finished') return false;
  stepRace(dt);
  return cars.every((c) => c.finished);
};
// The first frame waits for the photo textures, so no screenshot ever
// catches a half-loaded world. If an asset fails, the game still boots
// with the flat fallbacks (assets = null) — a missing texture must never
// stop the race.
function boot() {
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
}
loadAssets()
  .then((a) => {
    assets = a;
    boot();
  })
  .catch(() => {
    assets = null;
    boot();
  });
