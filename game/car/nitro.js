// car/nitro.js — the nitro bottle. Three short bursts of extra speed.
// Spend one now to pass, or keep them all for the last lap? The HUD keeps
// the choice in front of you the whole race.

export const NITRO = {
  CHARGES: 3,
  BOOST_SECONDS: 2.6,
  BOOST_FACTOR: 1.38, // multiplies engine acceleration (see car/physics.js)
  MIN_SPEED_TO_FIRE: 18, // no point firing it from a standstill
};

export function makeNitro() {
  return { charges: NITRO.CHARGES, active: 0, used: 0, cooldown: 0 };
}

/** Try to fire a charge. Returns true if a boost started. */
export function fireNitro(nitro, speed) {
  if (nitro.charges <= 0 || nitro.active > 0 || nitro.cooldown > 0) return false;
  if (speed < NITRO.MIN_SPEED_TO_FIRE) return false;
  nitro.charges -= 1;
  nitro.used += 1;
  nitro.active = NITRO.BOOST_SECONDS;
  return true;
}

/** Step the boost timer; returns 1 while boosting, else 0. */
export function nitroStep(nitro, dt) {
  if (nitro.active > 0) {
    nitro.active = Math.max(0, nitro.active - dt);
    if (nitro.active === 0) nitro.cooldown = 1.2;
    return 1;
  }
  if (nitro.cooldown > 0) nitro.cooldown = Math.max(0, nitro.cooldown - dt);
  return 0;
}

/** One-line strategy hint for the HUD. */
export function nitroAdvice(nitro, lap, totalLaps) {
  if (nitro.charges === 0) return 'Nitro empty — spent';
  if (lap >= totalLaps) return `NITRO ×${nitro.charges} — LAST LAP, use it!`;
  if (nitro.charges === NITRO.CHARGES) return `NITRO ×${nitro.charges} — save one for the last lap?`;
  return `NITRO ×${nitro.charges} left`;
}
