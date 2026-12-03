// race/garage.js — the garage: your setup before the lights go out.
// Three choices, each a real trade-off the race then makes you live with:
// aero, tyre compound and fuel load. The garage screen lists every system
// in the game so the depth is visible before a wheel turns.

export const SETUPS = {
  aero: [
    { id: 'high-downforce', name: 'HIGH DOWNFORCE', desc: 'Corner grip +8% · top speed -6 km/h', gripBonus: 0.08, topSpeed: -6 },
    { id: 'balanced', name: 'BALANCED', desc: 'No bonus, no penalty — the safe middle', gripBonus: 0, topSpeed: 0 },
    { id: 'low-drag', name: 'LOW DRAG', desc: 'Top speed +9 km/h · corner grip -6%', gripBonus: -0.06, topSpeed: 9 },
  ],
  tyres: [
    { id: 'SOFT', name: 'SOFT TYRES', desc: 'Grip 107% · wears in ~2 laps', compound: 'SOFT' },
    { id: 'MEDIUM', name: 'MEDIUM TYRES', desc: 'Grip 100% · lasts ~2 laps', compound: 'MEDIUM' },
    { id: 'HARD', name: 'HARD TYRES', desc: 'Grip 90% · lasts the race', compound: 'HARD' },
  ],
  fuel: [
    { id: 'light', name: 'LIGHT — 30L', desc: 'Fast start · MUST pit for fuel', litres: 30 },
    { id: 'medium', name: 'MEDIUM — 42L', desc: 'Balanced · pit or coast to finish', litres: 42 },
    { id: 'heavy', name: 'HEAVY — 58L', desc: 'Slow start · no fuel stop needed', litres: 58 },
  ],
};

export const SYSTEMS = [
  { name: 'GRIP', desc: 'Weather + rubbering: track changes' },
  { name: 'TYRES', desc: 'Soft / Med / Hard — wear and fade' },
  { name: 'FUEL LOAD', desc: 'Light is fast, heavy finishes' },
  { name: 'NITRO', desc: '3 bursts — now or last lap?' },
  { name: 'PIT WALL', desc: 'Live gaps, laps, brake points' },
  { name: 'RIVALS', desc: '5 AI drivers, own pace + pit plans' },
  { name: 'SLIPSTREAM', desc: 'Draft the car ahead: +8 top speed' },
  { name: 'BRAKING', desc: 'Every corner rated: brake early' },
];

export function defaultSetup() {
  return { aero: 'balanced', tyres: 'MEDIUM', fuel: 'medium' };
}

export function setupSummary(setup) {
  const aero = SETUPS.aero.find((a) => a.id === setup.aero);
  const tyre = SETUPS.tyres.find((t) => t.id === setup.tyres);
  const fuel = SETUPS.fuel.find((f) => f.id === setup.fuel);
  return { aero, tyre, fuel };
}

/** One-line pit-wall read on the chosen setup. */
export function setupAdvice(setup) {
  const { aero, tyre, fuel } = setupSummary(setup);
  const notes = [];
  if (fuel.id === 'light') notes.push('LIGHT fuel: you MUST pit — plan it for lap 2');
  if (fuel.id === 'heavy') notes.push('HEAVY fuel: no fuel stop, but you carry 21kg extra');
  if (tyre.id === 'SOFT') notes.push('SOFT tyres will fade by lap 3 — pit or nurse them');
  if (tyre.id === 'HARD') notes.push('HARD tyres: no tyre stop needed, but slower everywhere');
  if (aero.id === 'high-downforce') notes.push('HIGH DOWNFORCE: quick in the Esses, slow on the straight');
  if (aero.id === 'low-drag') notes.push('LOW DRAG: fastest on the straight, careful in the Hairpin');
  if (notes.length === 0) notes.push('Balanced setup — race it as it comes');
  return notes;
}
