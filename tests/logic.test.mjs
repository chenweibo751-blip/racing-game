// tests/logic.test.mjs — logic tests for APEX GRIP's pure modules.
// Run: node tests/logic.test.mjs
import assert from 'node:assert/strict';
import { buildCentreline, buildBrakeZones, pointAt, nearestSample, CONTROL_POINTS, PIT } from '../game/track/circuit.js';
import { weatherAt, gripAt, offTrackGrip, brakingDistance, GRIP } from '../game/track/grip.js';
import { makeCarState, stepCar, speedKmh, gearFor } from '../game/car/physics.js';
import { makeTyres, wearStep, tyreGrip, tyreLife, freshTyres } from '../game/car/tyres.js';
import { makeFuel, fuelStep, fuelWeightKg, lapsOfFuelLeft, canFinishWithoutStop, refuel } from '../game/car/fuel.js';
import { makeNitro, fireNitro, nitroStep, NITRO } from '../game/car/nitro.js';
import { makeRaceState, computePositions, gapTo, formatLapTime, TOTAL_LAPS } from '../game/race/pitwall.js';
import { defaultSetup, setupSummary, setupAdvice, SYSTEMS } from '../game/race/garage.js';

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// ── Circuit ──────────────────────────────────────────────────────────────
const cl = buildCentreline(CONTROL_POINTS);
check('circuit: closed loop has a sensible length', () => {
  assert.ok(cl.length > 5000 && cl.length < 12000, `length ${cl.length}`);
  assert.equal(cl.samples.length, CONTROL_POINTS.length * 24);
});
check('circuit: pointAt wraps around the lap', () => {
  const a = pointAt(cl, 10);
  const b = pointAt(cl, cl.length + 10);
  assert.ok(Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1);
});
check('circuit: nearestSample finds the start line', () => {
  const p = pointAt(cl, 0);
  const n = nearestSample(cl, p.x, p.y, 0);
  assert.ok(n.dist < 2, `dist ${n.dist}`);
  assert.ok(Math.abs(n.lateral) < 1);
});
check('circuit: brake zones exist before corners', () => {
  const zones = buildBrakeZones(cl);
  assert.ok(zones.length >= 3, `zones ${zones.length}`);
  for (const z of zones) assert.ok(z.entrySpeed >= 30 && z.entrySpeed <= 120);
});
check('circuit: pit lane sits inside the track bounds', () => {
  assert.ok(PIT.entryS < PIT.boxS && PIT.boxS < PIT.exitS);
  assert.ok(PIT.exitS < cl.length);
});

// ── Grip / weather ───────────────────────────────────────────────────────
check('grip: dry lap 1 is full grip on the line', () => {
  const w = weatherAt(1, 10, Infinity);
  assert.equal(w.stage, 'DRY');
  const g = gripAt(100, 0, 1, w, 0, cl.length);
  assert.ok(g > 0.99 && g <= 1.0, `grip ${g}`);
});
check('grip: rain on lap 2 cuts grip toward wet', () => {
  const w = weatherAt(2, 100, 90);
  assert.equal(w.stage, 'WET');
  assert.ok(Math.abs(w.wetness - 1) < 1e-9);
  const g = gripAt(100, 0, 2, w, 1, cl.length);
  assert.ok(g < 0.85, `wet grip ${g}`);
});
check('grip: rubbering-in rewards the racing line over laps', () => {
  const w = weatherAt(1, 10, Infinity);
  const lap1 = gripAt(100, 0, 1, w, 0, cl.length);
  const lap3 = gripAt(100, 0, 3, w, 2, cl.length);
  assert.ok(lap3 > lap1, `${lap1} -> ${lap3}`);
  const offLine = gripAt(100, 60, 3, w, 2, cl.length);
  assert.ok(offLine < lap3, `off-line ${offLine} < line ${lap3}`);
});
check('grip: grass is always slower than asphalt', () => {
  const w = weatherAt(1, 10, Infinity);
  assert.ok(offTrackGrip(w) < gripAt(100, 0, 1, w, 0, cl.length));
});
check('grip: wet braking distance is longer than dry', () => {
  assert.ok(brakingDistance(90, 0.002, 0.68) > brakingDistance(90, 0.002, 1.0));
});

// ── Car physics ──────────────────────────────────────────────────────────
check('physics: full throttle accelerates, brake stops', () => {
  const car = makeCarState(0, 0, 0);
  const env = { grip: 1, weightKg: 720, tyreGrip: 1 };
  for (let i = 0; i < 120; i++) stepCar(car, { throttle: 1, brake: 0, steer: 0, nitroBoost: 0 }, env, 1 / 60);
  assert.ok(car.speed > 60, `speed ${car.speed}`);
  const v = car.speed;
  for (let i = 0; i < 60; i++) stepCar(car, { throttle: 0, brake: 1, steer: 0, nitroBoost: 0 }, env, 1 / 60);
  assert.ok(car.speed < v * 0.2, `braked to ${car.speed}`);
});
check('physics: heavier fuel load accelerates slower', () => {
  const light = makeCarState(0, 0, 0);
  const heavy = makeCarState(0, 0, 0);
  const input = { throttle: 1, brake: 0, steer: 0, nitroBoost: 0 };
  for (let i = 0; i < 60; i++) {
    stepCar(light, input, { grip: 1, weightKg: 720, tyreGrip: 1 }, 1 / 60);
    stepCar(heavy, input, { grip: 1, weightKg: 720 + 58 * 0.75, tyreGrip: 1 }, 1 / 60);
  }
  assert.ok(light.speed > heavy.speed, `light ${light.speed} heavy ${heavy.speed}`);
});
check('physics: wet grip turns slower and slides more', () => {
  const dry = makeCarState(0, 0, 0);
  const wet = makeCarState(0, 0, 0);
  const input = { throttle: 1, brake: 0, steer: 1, nitroBoost: 0 };
  for (let i = 0; i < 180; i++) {
    stepCar(dry, input, { grip: 1, weightKg: 720, tyreGrip: 1 }, 1 / 60);
    stepCar(wet, input, { grip: 0.68, weightKg: 720, tyreGrip: 1 }, 1 / 60);
  }
  assert.ok(Math.abs(dry.heading) > Math.abs(wet.heading) * 0.9, `dry turn ${dry.heading} wet ${wet.heading}`);
});
check('physics: speedKmh and gears are sane', () => {
  assert.equal(speedKmh(0), 0);
  assert.ok(speedKmh(100) > 150 && speedKmh(100) < 250);
  assert.equal(gearFor(0), 'N');
  assert.equal(gearFor(120), '6');
});

// ── Tyres ────────────────────────────────────────────────────────────────
check('tyres: soft is grippier than hard, hard wears slower', () => {
  const soft = makeTyres('SOFT');
  const hard = makeTyres('HARD');
  assert.ok(tyreGrip(soft) > tyreGrip(hard));
  for (let i = 0; i < 600; i++) {
    wearStep(soft, { sliding: true, brake: 0, throttle: 1, offTrack: false, dt: 1 / 60 });
    wearStep(hard, { sliding: true, brake: 0, throttle: 1, offTrack: false, dt: 1 / 60 });
  }
  assert.ok(soft.wear > hard.wear, `soft ${soft.wear} hard ${hard.wear}`);
  assert.ok(tyreGrip(soft) < 1.0, 'worn soft loses grip');
});
check('tyres: a pit stop restores a fresh set', () => {
  const t = makeTyres('MEDIUM');
  t.wear = 0.8;
  freshTyres(t);
  assert.equal(t.wear, 0);
  assert.equal(tyreLife(t), 100);
});

// ── Fuel ─────────────────────────────────────────────────────────────────
check('fuel: full throttle burns faster than coasting', () => {
  const a = makeFuel(60);
  const b = makeFuel(60);
  for (let i = 0; i < 600; i++) {
    fuelStep(a, { throttle: 1, dt: 1 / 60 });
    fuelStep(b, { throttle: 0, dt: 1 / 60 });
  }
  assert.ok(a.litres < b.litres, `flat-out ${a.litres} coast ${b.litres}`);
});
check('fuel: weight and finish maths', () => {
  const f = makeFuel(58);
  assert.ok(Math.abs(fuelWeightKg(f) - 43.5) < 0.01);
  assert.ok(lapsOfFuelLeft(f) > 3);
  assert.ok(canFinishWithoutStop(f, 3));
  assert.ok(!canFinishWithoutStop(makeFuel(30), 3));
  refuel(f);
  assert.equal(f.litres, 60);
});

// ── Nitro ────────────────────────────────────────────────────────────────
check('nitro: three charges, one at a time, no firing from standstill', () => {
  const n = makeNitro();
  assert.equal(n.charges, NITRO.CHARGES);
  assert.equal(fireNitro(n, 5), false);
  assert.equal(fireNitro(n, 40), true);
  assert.equal(n.charges, 2);
  assert.equal(fireNitro(n, 40), false); // already boosting
  let boosted = 0;
  for (let i = 0; i < 300; i++) boosted += nitroStep(n, 1 / 60);
  assert.ok(boosted > 100, `boosted frames ${boosted}`);
});

// ── Race / pit wall ──────────────────────────────────────────────────────
check('pitwall: positions rank by progress, finished first', () => {
  const cars = [
    { lap: 2, s: 100, trackLength: cl.length, finished: false, finishTime: null, speed: 80 },
    { lap: 2, s: 500, trackLength: cl.length, finished: false, finishTime: null, speed: 80 },
    { lap: 3, s: 10, trackLength: cl.length, finished: true, finishTime: 200, speed: 0 },
  ];
  const pos = computePositions(cars);
  assert.equal(pos[0].car, cars[2]);
  assert.equal(pos[1].car, cars[1]);
  assert.equal(pos[2].car, cars[0]);
  assert.equal(pos[0].pos, 1);
});
check('pitwall: gaps are positive seconds', () => {
  const a = { lap: 2, s: 500, trackLength: cl.length, speed: 80 };
  const b = { lap: 2, s: 100, trackLength: cl.length, speed: 80 };
  const g = gapTo(a, b);
  assert.ok(g.gapSeconds > 0 && g.gapSeconds < 20, `gap ${g.gapSeconds}`);
});
check('pitwall: lap time formatting', () => {
  assert.equal(formatLapTime(82.441), '1:22.441');
  assert.equal(formatLapTime(null), '--:--.---');
});
check('pitwall: three-lap race', () => {
  assert.equal(TOTAL_LAPS, 3);
  const r = makeRaceState(cl.length);
  assert.equal(r.totalLaps, 3);
  assert.equal(r.phase, 'garage');
});

// ── Garage ───────────────────────────────────────────────────────────────
check('garage: default setup is balanced and advice mentions the trade-offs', () => {
  const s = defaultSetup();
  const sum = setupSummary(s);
  assert.equal(sum.aero.id, 'balanced');
  assert.equal(sum.tyre.compound, 'MEDIUM');
  assert.equal(sum.fuel.litres, 42);
  const advice = setupAdvice({ aero: 'balanced', tyres: 'SOFT', fuel: 'light' });
  assert.ok(advice.some((a) => a.includes('MUST pit')));
  assert.ok(SYSTEMS.length === 6);
});

console.log(`\n${passed} logic tests passed`);
