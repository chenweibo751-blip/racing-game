// car/tyres.js — tyre wear. A soft tyre is faster but dies; a hard tyre is
// slower but lasts. Wear is driven by sliding, braking and laps, and the
// grip it costs is shown live on the HUD.

export const COMPOUNDS = {
  SOFT: { name: 'SOFT', grip: 1.07, wearRate: 1.0, colour: '#ff4757', label: 'SOFT — fastest, wears fast' },
  MEDIUM: { name: 'MEDIUM', grip: 1.0, wearRate: 0.62, colour: '#ffd32a', label: 'MEDIUM — balanced' },
  HARD: { name: 'HARD', grip: 0.9, wearRate: 0.38, colour: '#dfe4ea', label: 'HARD — slow, lasts the race' },
};

export function makeTyres(compoundName) {
  const compound = COMPOUNDS[compoundName] || COMPOUNDS.MEDIUM;
  return { compound, wear: 0, stintLaps: 0 };
}

/**
 * Wear accrued in one frame. sliding and hard braking eat rubber;
 * smooth driving on the racing line is cheap. Sliding wear scales with
 * the slide itself (a touch of oversteer costs far less than a full
 * drift): the number passed in `slide` is the slide velocity.
 */
export function wearStep(tyres, { sliding, brake, throttle, offTrack, dt, wearMul = 1, slide }) {
  // How hard the car is sliding, 0..1: full rate only for a big drift.
  const slideF = typeof slide === 'number' ? Math.min(1, Math.abs(slide) / 12) : (sliding ? 1 : 0);
  let rate = 0.0028 * tyres.compound.wearRate;
  if (slideF > 0) rate += 0.055 * tyres.compound.wearRate * slideF;
  if (brake > 0.7) rate += 0.012 * tyres.compound.wearRate;
  if (offTrack) rate += 0.03 * tyres.compound.wearRate;
  if (throttle > 0.9) rate += 0.002 * tyres.compound.wearRate;
  tyres.wear = Math.min(1, tyres.wear + rate * dt * wearMul);
  return tyres.wear;
}

/** Grip factor from wear: fresh = compound grip, dead = most of it gone. */
export function tyreGrip(tyres) {
  const w = tyres.wear;
  const falloff = w < 0.55 ? w * 0.12 : 0.066 + (w - 0.55) * 0.72;
  return Math.max(0.55, tyres.compound.grip * (1 - falloff));
}

/** Remaining life as a percentage for the HUD. */
export function tyreLife(tyres) {
  return Math.round((1 - tyres.wear) * 100);
}

/** One-line advice the pit wall shows about the tyres. */
export function tyreAdvice(tyres) {
  if (tyres.wear > 0.82) return 'TYRES DEAD — pit now or lose 1.5s/lap';
  if (tyres.wear > 0.6) return 'Tyres fading — pit in 1 lap?';
  if (tyres.wear > 0.35) return 'Tyres at half life — holding up';
  return 'Tyres fresh';
}

/** Fresh set after a pit stop. */
export function freshTyres(tyres) {
  tyres.wear = 0;
  tyres.stintLaps = 0;
  return tyres;
}
