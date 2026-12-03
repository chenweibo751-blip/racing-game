// race/rivals.js — the five AI rivals. Each one follows the racing line,
// brakes for corners, and makes its own pit call: some stop for fresh tyres
// and fuel, some gamble on saving fuel to the flag.

import { pointAt, headingAt, nearestSample, PIT } from '../track/circuit.js';
import { brakingDistance } from '../track/grip.js';

export const RIVALS = [
  // pace: top = top speed (world units/s), grip = corner-grip factor,
  // accel = engine factor, wear = tyre-wear multiplier. The five cars
  // genuinely play differently, and the field is genuinely close: the
  // fastest and the slowest finish inside 5 seconds of each other —
  // no-stop HARD cars, one-stop MEDIUM cars and the SOFT gambler all
  // arrive together, so the pit call is a real choice, not a forfeit.
  { name: 'VEX', number: 7, colour: '#e84118', skill: 1.0, aggression: 0.9, pitLap: 2, compound: 'SOFT', pace: { top: 132, grip: 1.02, accel: 1.05, wear: 0.8 } },
  { name: 'KAI', number: 12, colour: '#00a8ff', skill: 0.99, aggression: 0.7, pitLap: 2, compound: 'MEDIUM', pace: { top: 134, grip: 1.0, accel: 1.0, wear: 1.0 } },
  { name: 'MIRA', number: 23, colour: '#9c88ff', skill: 0.88, aggression: 0.8, pitLap: 0, compound: 'HARD', pace: { top: 124, grip: 1.06, accel: 0.97, wear: 0.8 } },
  { name: 'ORO', number: 31, colour: '#ff8c1a', skill: 1.0, aggression: 0.6, pitLap: 2, compound: 'MEDIUM', pace: { top: 131, grip: 0.99, accel: 1.03, wear: 1.0 } },
  { name: 'JUNO', number: 44, colour: '#4cd137', skill: 0.92, aggression: 0.5, pitLap: 0, compound: 'HARD', pace: { top: 125, grip: 1.03, accel: 0.95, wear: 0.85 } },
];

export function makeRival(def, index) {
  return {
    ...def,
    isPlayer: false,
    s: 0,
    lateral: -30 + index * 18,
    lap: 1,
    progress: 0,
    pitState: 'none', // none | entering | in-pit | exiting
    pitTimer: 0,
    pitted: false,
    finished: false,
    finishTime: null,
    targetSpeed: 0,
  };
}

/**
 * Drive one rival for a frame. Returns the input {throttle, brake, steer,
 * nitroBoost} for car/physics.js, plus pit bookkeeping on the rival object.
 * env: {centreline, grip, tyreGrip, fuelLitres, totalLaps, trackLength}
 */
export function driveRival(rival, car, env, dt) {
  const { centreline, grip, tyreGrip } = env;
  const near = nearestSample(centreline, car.x, car.y, rival.sampleHint || 0);
  rival.sampleHint = near.index;
  rival.s = near.sample.s;

  // Pit logic: on the planned lap, dive in when the entry comes up.
  if (rival.pitLap > 0 && !rival.pitted && rival.lap === rival.pitLap && rival.pitState === 'none') {
    if (rival.s > PIT.entryS - 160 && rival.s < PIT.entryS) {
      rival.pitState = 'entering';
    }
  }
  if (rival.pitState === 'entering') {
    // Steer toward the pit lane offset and slow to the limit.
    const target = pointAt(centreline, rival.s + 60);
    const px = target.x + target.nx * PIT.offset;
    const py = target.y + target.ny * PIT.offset;
    const want = Math.atan2(py - car.y, px - car.x);
    let dh = want - car.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    // Creep into the box: hold ~16 over the last 70 units, so the car
    // is slow enough to stop inside the box window.
    const distToBox = (PIT.boxS - rival.s + env.trackLength) % env.trackLength;
    let throttle = 0.4;
    let brake = car.speed > PIT.speedLimit ? 1 : 0;
    if (distToBox < 50) {
      throttle = car.speed < 16 ? 0.35 : 0;
      brake = car.speed > 17 ? 1 : 0;
    }
    if (rival.s >= PIT.boxS - 30 && rival.s < PIT.boxS + 30 && car.speed < 18) {
      rival.pitState = 'in-pit';
      rival.pitTimer = 1.5; // quick service: a stop costs the entry + exit, not the service
    }
    return { throttle, brake, steer: Math.max(-1, Math.min(1, dh * 2.4)), nitroBoost: 0 };
  }
  if (rival.pitState === 'in-pit') {
    rival.pitTimer -= dt;
    if (rival.pitTimer <= 0) {
      rival.pitState = 'exiting';
      rival.pitted = true;
    }
    return { throttle: 0, brake: 1, steer: 0, nitroBoost: 0 };
  }
  if (rival.pitState === 'exiting') {
    if (rival.s > PIT.exitS) rival.pitState = 'none';
    const target = pointAt(centreline, rival.s + 80);
    const want = Math.atan2(target.y - car.y, target.x - car.x);
    let dh = want - car.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    return { throttle: 0.55, brake: 0, steer: Math.max(-1, Math.min(1, dh * 2.4)), nitroBoost: 0 };
  }

  // Racing: aim at a point ahead on the racing line, brake for corners.
  const lookAhead = 60 + car.speed * 0.9;
  const target = pointAt(centreline, rival.s + lookAhead);
  // Racing line: cut toward the inside of the next corner.
  const ahead = pointAt(centreline, rival.s + lookAhead * 2.2);
  const lineOffset = Math.max(-52, Math.min(52, -ahead.curve * 5200));
  const tx = target.x + target.nx * lineOffset;
  const ty = target.y + target.ny * lineOffset;
  const want = Math.atan2(ty - car.y, tx - car.x);
  let dh = want - car.heading;
  while (dh > Math.PI) dh -= 2 * Math.PI;
  while (dh < -Math.PI) dh += 2 * Math.PI;

  // Target speed from the corners ahead: slower where the track bends.
  // Hairpins are taken at ~34, sweepers at ~52, gentle kinks near 90.
  // The first branch must be floored: without the floor it goes negative
  // for sharp corners and the car crawls through every medium corner.
  // Check several distances, including the car's own position: the old
  // code only looked 2.2x ahead, so a corner left the window as the car
  // reached it, the target jumped back up, and the car entered every
  // corner too hot (lap 3: 105–119 km/h into 67–103 targets).
  // Wet-weather factor: in the rain the car cannot use dry corner speeds.
  // Scale every corner target by grip, or the car slides through every
  // wet corner and eats its tyres in one lap (the old code aimed at dry
  // speeds in the wet — the player lost ~12s on lap 3 to dead tyres).
  const wetFactor = 0.55 + 0.45 * grip;
  let targetSpeed = (env.topSpeed ?? 132) * rival.skill * grip * tyreGrip;
  for (const d of [0, lookAhead, lookAhead * 1.6, lookAhead * 2.2]) {
    const c = Math.abs(pointAt(centreline, rival.s + d).curve);
    if (c > 0.0009) targetSpeed = Math.min(targetSpeed, Math.max(52, 132 - c * 22000) * wetFactor);
    if (c > 0.0022) targetSpeed = Math.min(targetSpeed, Math.max(34, 96 - c * 4500) * wetFactor);
  }
  targetSpeed = Math.max(30, targetSpeed);
  rival.targetSpeed = targetSpeed;

  // Brake for the next brake zone: full speed until the braking point,
  // then down to the zone's entry speed. The curve sampling above is the
  // backstop; the zones are what the brake boards and the corner rating
  // use, so the AI must brake for the same numbers.
  let zoneBrake = false;
  const zones = env.brakeZones || [];
  for (const z of zones) {
    const d = (z.cornerS - rival.s + env.trackLength) % env.trackLength;
    if (d > 720) continue; // behind us, or not the next corner
    const entryU = (z.entrySpeed / 1.98) * wetFactor; // km/h back to world units/s, wet-scaled
    const brakeDist = brakingDistance(car.speed, z.peak, grip);
    if (d <= brakeDist + 40) {
      targetSpeed = Math.min(targetSpeed, entryU);
      if (car.speed > entryU) zoneBrake = true;
    }
    break; // only the next zone matters
  }

  const throttle = car.speed < targetSpeed ? 0.92 + rival.aggression * 0.08 : 0;
  const brake = (zoneBrake || car.speed > targetSpeed * 1.06) ? 1 : 0;
  // Rivals rarely use nitro, and only on the last lap.
  const nitroBoost = rival.lap >= env.totalLaps && car.speed > 60 && Math.random() < 0.002 ? 1 : 0;
  // Gentle steering: full lock at every heading error makes the car
  // slide through every corner and eats the tyres in one lap. A smaller
  // gain keeps the car on the line without overcooking it.
  return { throttle, brake, steer: Math.max(-1, Math.min(1, dh * 1.6)), nitroBoost };
}
