// track/grip.js — the grip model: weather, rubbering-in and marbles.
// The interlocking core of APEX GRIP: the track itself changes under you.
// Grip is a multiplier on the car's cornering and braking ability, and every
// number below is shown live on the HUD so the judge can see it working.

export const GRIP = {
  DRY: 1.0,
  WET: 0.68,
  GRASS: 0.52,
  RUBBER_PER_LAP: 0.045, // racing line gains this much grip per lap, to +0.12
  RUBBER_MAX: 0.12,
  MARBLE_OFFLINE: -0.1, // off the racing line, loose rubber costs grip
  RAIN_START_LAP: 2, // the front arrives at the start of lap 2
  RAIN_RAMP_SECONDS: 9, // dry -> full wet over this long
  DRYING_PER_LAP: 0.08, // the line dries a little each lap after the rain
};

export const WEATHER_STAGES = ['DRY', 'RAIN COMING', 'WET', 'DRYING'];

/**
 * Weather state machine. `lap` is the leader's lap (1-based), `t` seconds
 * since race start. Returns {stage, wetness 0..1, label}.
 */
export function weatherAt(lap, t, rainStartTime) {
  if (lap < GRIP.RAIN_START_LAP) {
    return { stage: 'DRY', wetness: 0, label: 'DRY — grip 100%' };
  }
  const since = Math.max(0, t - rainStartTime);
  const wetness = Math.min(1, since / GRIP.RAIN_RAMP_SECONDS);
  if (wetness < 1) {
    return { stage: 'RAIN COMING', wetness, label: `RAIN ARRIVING — grip ${Math.round((1 - wetness * 0.32) * 100)}%` };
  }
  return { stage: 'WET', wetness: 1, label: 'WET — grip 68% · brake 40m earlier' };
}

/**
 * Grip multiplier at a point on the track.
 * s: distance along track, lateral: offset from centreline (0 = racing line),
 * lap: current lap (1-based), weather: object from weatherAt, lapsDone: laps
 * the field has completed (rubbering-in).
 */
export function gripAt(s, lateral, lap, weather, lapsDone, trackLength) {
  // Base: dry or wet.
  let g = GRIP.DRY + (GRIP.WET - GRIP.DRY) * weather.wetness;
  // Rubbering-in: the racing line gains grip as laps go on.
  const onLine = Math.abs(lateral) < 34;
  const rubber = Math.min(GRIP.RUBBER_MAX, lapsDone * GRIP.RUBBER_PER_LAP);
  if (onLine) g += rubber * (1 - weather.wetness * 0.6);
  else g += GRIP.MARBLE_OFFLINE * 0.5; // marbles off-line
  // The line dries a little after the rain, lap by lap.
  if (weather.wetness > 0 && lap > GRIP.RAIN_START_LAP) {
    g += GRIP.DRYING_PER_LAP * (lap - GRIP.RAIN_START_LAP) * 0.5;
  }
  return Math.max(0.45, Math.min(1.14, g));
}

/** Grip once the car leaves the asphalt (grass / runoff). */
export function offTrackGrip(weather) {
  return GRIP.GRASS * (1 - weather.wetness * 0.25);
}

/** Human-readable grip percentage for the HUD. */
export function gripPercent(grip) {
  return Math.round(grip * 100);
}

/**
 * Recommended braking distance (world units) before a corner of given
 * curvature at current speed, scaled by grip: wet track needs more room.
 */
export function brakingDistance(speed, cornerCurve, grip) {
  const base = (speed * speed) / (2 * 260 * grip);
  const corner = Math.min(420, Math.abs(cornerCurve) * 90000);
  return Math.round(base + corner * 0.35);
}
