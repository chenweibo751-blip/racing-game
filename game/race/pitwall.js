// race/pitwall.js — the race itself: laps, timing, positions, live gaps,
// pit stops and the messages the pit wall radios you. Pure state, no drawing.

export const TOTAL_LAPS = 3;

export function makeRaceState(trackLength) {
  return {
    trackLength,
    totalLaps: TOTAL_LAPS,
    phase: 'garage', // garage | countdown | racing | finished
    countdown: 0,
    time: 0,
    rainStartTime: null,
    lapStartTime: 0,
    currentLap: 1,
    lapTimes: [],
    bestLap: null,
    lastLap: null,
    positions: [],
    messages: [],
    playerFinished: false,
    playerFinishTime: null,
    winner: null,
  };
}

export function raceMessage(race, text, kind = 'info') {
  race.messages.unshift({ text, kind, at: race.time });
  if (race.messages.length > 5) race.messages.length = 5;
}

/** Progress of a car in "lap units" for ranking: lap * length + s. */
export function carProgress(car) {
  return (car.lap - 1) * car.trackLength + car.s;
}

/**
 * Rank all cars by progress (finished cars first, by finish time).
 * Returns array of {car, pos} sorted best first.
 */
export function computePositions(cars) {
  const sorted = [...cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return carProgress(b) - carProgress(a);
  });
  return sorted.map((car, i) => ({ car, pos: i + 1 }));
}

/**
 * Gap in seconds between car A (ahead) and car B (behind), from progress
 * and current speed. Returns {gapSeconds, label}.
 */
export function gapTo(carAhead, carBehind) {
  const diff = carProgress(carAhead) - carProgress(carBehind);
  const speed = Math.max(20, carBehind.speed || 40);
  const seconds = Math.max(0, diff / speed);
  return { gapSeconds: seconds, label: seconds < 0.05 ? '—' : `+${seconds.toFixed(1)}s` };
}

/**
 * Gap of one car to the leader, timed at the LEADER's speed. Every gap on
 * screen (tower, HUD ahead/behind, results) is derived from leader-gaps,
 * so the tower and the HUD can never disagree: GAP AHEAD is exactly the
 * tower gap of the player minus the tower gap of the car ahead.
 */
export function gapToLeader(leader, car) {
  const diff = carProgress(leader) - carProgress(car);
  const speed = Math.max(20, leader.speed || 40);
  const seconds = Math.max(0, diff / speed);
  return { gapSeconds: seconds, label: seconds < 0.05 ? '—' : `+${seconds.toFixed(1)}s` };
}

/** Gap between two cars, as the difference of their leader-gaps. */
export function gapBetween(leader, carAhead, carBehind) {
  const seconds = Math.max(
    0,
    gapToLeader(leader, carBehind).gapSeconds - gapToLeader(leader, carAhead).gapSeconds,
  );
  return { gapSeconds: seconds, label: seconds < 0.05 ? '—' : `+${seconds.toFixed(1)}s` };
}

/** Record a lap crossing for a car; returns the lap time in seconds, or
 * null when the crossing only completes the grid stub (lap 1 starts on
 * the grid 350 units before the line, so that "lap" is 4 seconds long
 * and must never count as a timed lap — it used to fake the best lap). */
export function crossLine(race, car, now) {
  const lapTime = now - race.lapStartTime;
  const completedFullLap = car.lap > 1;
  car.lap += 1;
  if (car.isPlayer) {
    if (completedFullLap) {
      race.lapTimes.push(lapTime);
      race.lastLap = lapTime;
      if (!race.bestLap || lapTime < race.bestLap) race.bestLap = lapTime;
    }
    race.lapStartTime = now;
    race.currentLap = car.lap;
    if (car.lap === 2 && race.rainStartTime === null) {
      race.rainStartTime = now;
      raceMessage(race, '🌧 RAIN — grip 68%, brake earlier', 'weather');
    }
    if (car.lap > TOTAL_LAPS && !car.finished) {
      car.finished = true;
      car.finishTime = now;
      race.playerFinished = true;
      race.playerFinishTime = now;
    }
  }
  return completedFullLap ? lapTime : null;
}

/** Format seconds as M:SS.mmm. */
export function formatLapTime(t) {
  if (t === null || t === undefined || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}

/** Format a race clock as M:SS. */
export function formatClock(t) {
  const m = Math.floor(t / 60);
  const s = Math.floor(t - m * 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}
