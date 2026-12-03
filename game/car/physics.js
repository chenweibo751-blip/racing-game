// car/physics.js — the car itself: throttle, brake, steering, drift and
// off-track behaviour. One step per frame; grip is supplied by track/grip.js,
// weight by car/fuel.js, tyre state by car/tyres.js.

export const CAR = {
  LENGTH: 46,
  WIDTH: 24,
  MASS_BASE_KG: 720,
  ENGINE_ACCEL: 62, // world units / s^2 at full throttle, dry, light
  BRAKE_DECEL: 150,
  DRAG: 0.00042, // quadratic drag coefficient
  ROLLING: 6,
  MAX_STEER: 0.52, // radians of wheel angle at standstill
  STEER_FALLOFF: 0.011, // steering authority lost per unit of speed
  WHEELBASE: 30, // world units between the axles (~ the car is 46 long)
  GRIP_LATERAL: 26, // lateral accel the tyres can hold, world units / s^2
  SLIDE_FRICTION: 0.35, // extra drag while sliding
};

export function makeCarState(x, y, heading) {
  return {
    x,
    y,
    heading,
    speed: 0, // forward speed, world units / s
    slide: 0, // lateral slide velocity
    steer: 0,
    throttle: 0,
    brake: 0,
    offTrack: false,
    airborne: false,
  };
}

/**
 * Step one car forward by dt seconds.
 * input: {throttle 0..1, brake 0..1, steer -1..1, nitroBoost 0|1}
 * env: {grip (0.45..1.14), weightKg, tyreGrip (0..1.1)}
 * Returns the same state object, mutated.
 */
export function stepCar(car, input, env, dt) {
  const { grip, weightKg, tyreGrip } = env;
  const massFactor = CAR.MASS_BASE_KG / weightKg;
  const nitro = input.nitroBoost ? 1.38 : 1;
  // Draft (slipstream) and the car's own engine: a car tucked behind
  // another goes faster on the straight, a stronger engine pulls harder.
  const draft = env.draft ? 1.07 : 1;
  const accel = env.accel ?? 1;

  // Longitudinal: engine vs brakes vs drag.
  const engine = input.throttle * CAR.ENGINE_ACCEL * massFactor * grip * nitro * draft * accel;
  const braking = input.brake * CAR.BRAKE_DECEL * grip * tyreGrip;
  const drag = CAR.DRAG * car.speed * Math.abs(car.speed) + CAR.ROLLING * Math.sign(car.speed);
  car.speed += (engine - braking - drag) * dt;
  if (input.brake > 0 && car.speed < 0.5 && input.throttle <= 0) {
    car.speed = Math.max(-14, car.speed - input.brake * 40 * dt); // reverse
  }
  if (car.speed < 0 && input.throttle > 0) car.speed = 0;
  const speedCap = env.speedCap ?? 132;
  car.speed = Math.max(-14, Math.min(speedCap * nitro * (env.draft ? 1.06 : 1), car.speed));

  // Steering: less authority the faster you go; grip caps the turn rate.
  // Bicycle model: turn rate = speed * tan(steer) / wheelbase, capped by
  // the lateral grip the tyres can hold (lateral accel / speed).
  const steerAuthority = CAR.MAX_STEER / (1 + car.speed * CAR.STEER_FALLOFF);
  const targetSteer = input.steer * steerAuthority;
  car.steer += (targetSteer - car.steer) * Math.min(1, dt * 9);
  const lateralLimit = CAR.GRIP_LATERAL * grip * tyreGrip;
  const wantTurn = (car.steer * car.speed) / CAR.WHEELBASE;
  const maxTurn = lateralLimit / Math.max(24, Math.abs(car.speed));
  const turnRate = Math.max(-maxTurn, Math.min(maxTurn, wantTurn));
  car.heading += turnRate * dt;

  // Slide: when the wanted turn exceeds grip, the car drifts and scrubs speed.
  const slideWant = Math.abs(wantTurn) - maxTurn;
  const sliding = slideWant > 0 && Math.abs(car.speed) > 26;
  if (sliding) {
    car.slide += Math.sign(wantTurn) * slideWant * dt * 3.2;
    car.speed -= car.speed * CAR.SLIDE_FRICTION * dt * 0.9;
  } else {
    car.slide *= Math.max(0, 1 - dt * 7);
  }
  car.slide = Math.max(-26, Math.min(26, car.slide));

  // Integrate.
  const hx = Math.cos(car.heading);
  const hy = Math.sin(car.heading);
  const px = -hy;
  const py = hx;
  car.x += (hx * car.speed + px * car.slide) * dt;
  car.y += (hy * car.speed + py * car.slide) * dt;
  car.throttle = input.throttle;
  car.brake = input.brake;
  car.sliding = sliding;
  return car;
}

/** Speed in km/h for the HUD (world units are ~0.55 m). */
export function speedKmh(speed) {
  return Math.round(Math.abs(speed) * 3.6 * 0.55 * 10) / 10;
}

/** Gear from speed, for the HUD flavour. */
export function gearFor(speed) {
  const kmh = speedKmh(speed);
  if (kmh < 1) return 'N';
  if (kmh < 70) return '1';
  if (kmh < 110) return '2';
  if (kmh < 150) return '3';
  if (kmh < 185) return '4';
  if (kmh < 215) return '5';
  return '6';
}
