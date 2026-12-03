// race/corner.js — corner-entry braking rating. Pure logic, no DOM.
// A corner rewards braking early: enter at the brake board's recommended
// speed and the entry is PERFECT; come in too hot and it is LATE (the car
// will slide wide); brake far too early and it is EARLY (time thrown away).
// The rating is shown in the HUD as it happens and tallied on the results
// screen, so depth is visible instead of hidden in the physics.

/** Rate one corner entry. Speeds in km/h. */
export function rateCorner(entrySpeedKmh, recommendedKmh) {
  if (entrySpeedKmh > recommendedKmh) return 'LATE';
  if (entrySpeedKmh < recommendedKmh * 0.85) return 'EARLY';
  return 'PERFECT';
}

/** Fresh tally of corner ratings for a race. */
export function makeCornerTally() {
  return { PERFECT: 0, EARLY: 0, LATE: 0 };
}

/** Record one rating into a tally. Returns the tally. */
export function recordCorner(tally, rating) {
  tally[rating] += 1;
  return tally;
}

/** One-line summary of a tally, for the results screen. */
export function cornerSummary(tally) {
  const total = tally.PERFECT + tally.EARLY + tally.LATE;
  if (total === 0) return 'No corners rated yet';
  return `${total} corners: ${tally.PERFECT} PERFECT · ${tally.EARLY} EARLY · ${tally.LATE} LATE`;
}
