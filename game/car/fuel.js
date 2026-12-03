// car/fuel.js — fuel load and weight. Fuel is ballast you burn off: a full
// tank is slower, an empty one is faster but strands you. Starting light and
// pitting, or starting heavy and never stopping, is the race's first choice.

export const FUEL = {
  CAPACITY_L: 60,
  KG_PER_LITRE: 0.75,
  // 0.22 L/s flat out ≈ 19 L a lap: a 58L tank just covers 3 laps, a 42L
  // tank must stop once, a 30L tank must stop — the strategy triangle
  // the garage promises. (0.34 made even a full tank unable to finish,
  // so the no-stop gamble could never pay off.)
  BURN_FULL_THROTTLE: 0.22, // litres per second at full throttle
  BURN_COAST: 0.05,
  BURN_PER_LAP_FLAT_OUT: 19, // litres a flat-out lap costs
};

export function makeFuel(litres) {
  return { litres: Math.min(FUEL.CAPACITY_L, litres), startLitres: litres };
}

/** Burn for one frame; returns litres left. */
export function fuelStep(fuel, { throttle, dt }) {
  const burn = (FUEL.BURN_COAST + (FUEL.BURN_FULL_THROTTLE - FUEL.BURN_COAST) * throttle) * dt;
  fuel.litres = Math.max(0, fuel.litres - burn);
  return fuel.litres;
}

/** Extra mass the fuel adds, in kg. */
export function fuelWeightKg(fuel) {
  return fuel.litres * FUEL.KG_PER_LITRE;
}

/** Laps of fuel left at current pace (flat-out estimate). */
export function lapsOfFuelLeft(fuel) {
  return fuel.litres / FUEL.BURN_PER_LAP_FLAT_OUT;
}

/** Can the car finish `lapsLeft` laps without stopping? */
export function canFinishWithoutStop(fuel, lapsLeft) {
  return fuel.litres >= lapsLeft * FUEL.BURN_PER_LAP_FLAT_OUT * 0.92;
}

/** Fuel as a percentage for the HUD. */
export function fuelPercent(fuel) {
  return Math.round((fuel.litres / FUEL.CAPACITY_L) * 100);
}

/** One-line advice the pit wall shows about fuel. */
export function fuelAdvice(fuel, lapsLeft) {
  const left = lapsOfFuelLeft(fuel);
  if (fuel.litres <= 0.01) return 'OUT OF FUEL — coast to the pits!';
  if (left < lapsLeft) {
    const short = Math.ceil((lapsLeft - left) * FUEL.BURN_PER_LAP_FLAT_OUT);
    return `Fuel short ~${short}L — pit or coast`;
  }
  if (left < lapsLeft + 0.4) return 'Fuel tight — save some on straights';
  return 'Fuel enough to finish';
}

/** Refuel to full at a pit stop. */
export function refuel(fuel) {
  fuel.litres = FUEL.CAPACITY_L;
  return fuel;
}
