// track/circuit.js — the circuit itself: a closed Catmull-Rom loop, its samples,
// curvature, brake zones and the pit lane. Pure geometry, no DOM, no rendering.
import { speedKmh } from '../car/physics.js';

export const TRACK_WIDTH = 150;
export const WORLD_W = 3200;
export const WORLD_H = 2300;

// Control points of the "Meridian Ring" circuit (world units, y down).
// A long start straight, a fast right kink, a hairpin, an S-section and a
// downhill left that feeds back onto the straight.
export const CONTROL_POINTS = [
  [1600, 330],
  [2100, 320],
  [2520, 470],
  [2740, 790],
  [2670, 1120],
  [2320, 1330],
  [2430, 1680],
  [2130, 1950],
  [1680, 1980],
  [1330, 1760],
  [1080, 1860],
  [790, 1640],
  [640, 1290],
  [700, 880],
  [950, 620],
  [1250, 430],
];

export const SECTOR_NAMES = ['Sunrise Straight', 'Kink', 'Hairpin', 'Esses', 'Downhill'];

/** Catmull-Rom sample of a closed loop. Returns {x, y} for parameter t in [0, n). */
export function catmullRom(points, t) {
  const n = points.length;
  const i = Math.floor(t) % n;
  const p0 = points[(i - 1 + n) % n];
  const p1 = points[i];
  const p2 = points[(i + 1) % n];
  const p3 = points[(i + 2) % n];
  const u = t - Math.floor(t);
  const u2 = u * u;
  const u3 = u2 * u;
  return {
    x:
      0.5 *
      (2 * p1[0] +
        (-p0[0] + p2[0]) * u +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3),
    y:
      0.5 *
      (2 * p1[1] +
        (-p0[1] + p2[1]) * u +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3),
  };
}

/**
 * Build the sampled centreline. samplesPerSegment controls density.
 * Each sample: {x, y, s (distance along track), nx, ny (left normal),
 * curve (signed curvature, 1/units), corner (bool), sector (index)}.
 */
export function buildCentreline(points, samplesPerSegment = 24) {
  const n = points.length;
  const raw = [];
  for (let i = 0; i < n * samplesPerSegment; i++) {
    raw.push(catmullRom(points, i / samplesPerSegment));
  }
  const samples = [];
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i];
    const b = raw[(i + 1) % raw.length];
    if (i > 0) s += Math.hypot(b.x - a.x, b.y - a.y);
    samples.push({ x: a.x, y: a.y, s, nx: 0, ny: 0, curve: 0, corner: false, sector: 0 });
  }
  const total = s + Math.hypot(raw[0].x - raw[raw.length - 1].x, raw[0].y - raw[raw.length - 1].y);
  // Normals + curvature from neighbours.
  for (let i = 0; i < samples.length; i++) {
    const prev = samples[(i - 1 + samples.length) % samples.length];
    const next = samples[(i + 1) % samples.length];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    samples[i].nx = -dy / len;
    samples[i].ny = dx / len;
    // Signed curvature via the turn angle over the local step.
    const a1 = Math.atan2(samples[i].y - prev.y, samples[i].x - prev.x);
    const a2 = Math.atan2(next.y - samples[i].y, next.x - samples[i].x);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const step = Math.hypot(next.x - samples[i].x, next.y - samples[i].y) || 1;
    samples[i].curve = d / step;
  }
  const maxCurve = Math.max(...samples.map((p) => Math.abs(p.curve)));
  for (const p of samples) {
    p.corner = Math.abs(p.curve) > maxCurve * 0.45;
    p.sector = Math.min(4, Math.floor((p.s / total) * 5));
  }
  return { samples, length: total };
}

/**
 * Brake zones: for each corner cluster, a marker placed one braking distance
 * before the corner entry, with the recommended entry speed.
 */
export function buildBrakeZones(centreline) {
  const { samples, length } = centreline;
  const zones = [];
  let i = 0;
  while (i < samples.length) {
    if (!samples[i].corner) {
      i++;
      continue;
    }
    let j = i;
    let peak = 0;
    while (j < samples.length && samples[j].corner) {
      peak = Math.max(peak, Math.abs(samples[j].curve));
      j++;
    }
    const entry = samples[i];
    // Braking distance grows with corner sharpness: 260..620 world units.
    const brakeDist = 260 + (peak / 0.004) * 360;
    const markerS = (entry.s - brakeDist + length) % length;
    // Recommended entry speed, in km/h like the HUD and the rating use.
    // It must be the SAME number the drivers aim for (driveRival's corner
    // caps), or the rating is a lie: the old linear formula disagreed
    // with the AI and every corner rated EARLY or LATE, never PERFECT.
    const targetU = Math.min(Math.max(52, 132 - peak * 22000), Math.max(34, 96 - peak * 4500));
    const entrySpeed = Math.round(speedKmh(targetU));
    zones.push({ s: markerS, cornerS: entry.s, entrySpeed, peak });
    i = j;
  }
  return zones;
}

/** Nearest centreline sample to (x, y), searching locally around `hint` index. */
export function nearestSample(centreline, x, y, hint = 0) {
  const { samples } = centreline;
  const n = samples.length;
  let best = hint % n;
  let bestD = Infinity;
  // Local window first (cars move a little per frame).
  for (let k = -40; k <= 40; k++) {
    const idx = (hint + k + n * 2) % n;
    const p = samples[idx];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) {
      bestD = d;
      best = idx;
    }
  }
  // If the local search looks bad (teleport / first frame), scan everything.
  if (bestD > 400 * 400) {
    for (let idx = 0; idx < n; idx++) {
      const p = samples[idx];
      const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
    }
  }
  const p = samples[best];
  const lat = (x - p.x) * p.nx + (y - p.y) * p.ny;
  return { index: best, sample: p, lateral: lat, dist: Math.sqrt(bestD) };
}

/** Point on the centreline at distance s (wraps), with its normal. */
export function pointAt(centreline, s) {
  const { samples, length } = centreline;
  const wrapped = ((s % length) + length) % length;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (samples[mid].s <= wrapped) lo = mid;
    else hi = mid - 1;
  }
  const a = samples[lo];
  const b = samples[(lo + 1) % samples.length];
  const span = (b.s > a.s ? b.s - a.s : length - a.s + b.s) || 1;
  const t = Math.min(1, Math.max(0, (wrapped - a.s) / span));
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    nx: a.nx + (b.nx - a.nx) * t,
    ny: a.ny + (b.ny - a.ny) * t,
    curve: a.curve + (b.curve - a.curve) * t,
    heading: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/** Heading (radians) of the track at distance s. */
export function headingAt(centreline, s) {
  return pointAt(centreline, s).heading;
}

/** Pit lane: the entry/exit sit on the start straight (s 0..520), offset outside. */
export const PIT = {
  entryS: 40,
  exitS: 520,
  offset: 118,
  speedLimit: 70, // pit-lane limit: the stop costs the slow entry + exit, not a crawl
  boxS: 280,
};
