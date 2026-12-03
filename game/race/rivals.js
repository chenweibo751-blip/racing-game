// race/rivals.js — the five AI rivals. Each one follows the racing line,
// brakes for corners, and makes its own pit call: some stop for fresh tyres
// and fuel, some gamble on saving fuel to the flag.

import { pointAt, headingAt, nearestSample, PIT } from '../track/circuit.js';

export const RIVALS = [
  { name: 'VEX', number: 7, colour: '#e84118', skill: 1.0, aggression: 0.9, pitLap: 2, compound: 'SOFT' },
  { name: 'KAI', number: 12, colour: '#00a8ff', skill: 0.97, aggression: 0.7, pitLap: 2, compound: 'MEDIUM' },
  { name: 'MIRA', number: 23, colour: '#9c88ff', skill: 0.95, aggression: 0.8, pitLap: 0, compound: 'HARD' },
  { name: 'ORO', number: 31, colour: '#fbc531', skill: 0.93, aggression: 0.6, pitLap: 2, compound: 'MEDIUM' },
  { name: 'JUNO', number: 44, colour: '#4cd137', skill: 0.9, aggression: 0.5, pitLap: 0, compound: 'HARD' },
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
    const brake = car.speed > PIT.speedLimit ? 1 : 0;
    if (rival.s >= PIT.boxS - 30 && rival.s < PIT.boxS + 30 && car.speed < 12) {
      rival.pitState = 'in-pit';
      rival.pitTimer = 6.5;
    }
    return { throttle: brake ? 0 : 0.4, brake, steer: Math.max(-1, Math.min(1, dh * 2.4)), nitroBoost: 0 };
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

  // Target speed from the corner ahead: slower where the track bends.
  const cornerAhead = Math.abs(ahead.curve);
  let targetSpeed = 132 * rival.skill * grip * tyreGrip;
  if (cornerAhead > 0.0009) targetSpeed = Math.min(targetSpeed, 128 - cornerAhead * 26000);
  if (cornerAhead > 0.0022) targetSpeed = Math.min(targetSpeed, 78 - cornerAhead * 12000);
  targetSpeed = Math.max(30, targetSpeed);
  rival.targetSpeed = targetSpeed;

  const throttle = car.speed < targetSpeed ? 0.92 + rival.aggression * 0.08 : 0;
  const brake = car.speed > targetSpeed * 1.06 ? 1 : 0;
  // Rivals rarely use nitro, and only on the last lap.
  const nitroBoost = rival.lap >= env.totalLaps && car.speed > 60 && Math.random() < 0.002 ? 1 : 0;
  return { throttle, brake, steer: Math.max(-1, Math.min(1, dh * 2.6)), nitroBoost };
}
