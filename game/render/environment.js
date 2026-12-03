// render/environment.js — realistic surroundings for MERIDIAN RING.
// ROUND 5 (2026-12-03): the blueprint sheet is gone. No datum crosses,
// no corner notes, no title block, no dimension lines, no graph paper —
// the user wants REALISTIC: real grass (photo texture), a real
// grandstand, real trees, tyre walls. The world is the picture now.
//
// Placement is inherited from round 4 (grandstand west of the circuit,
// tyre walls outside the corners) so the overview framing still works;
// only the drawing changed.

import { TRACK_WIDTH, pointAt, nearestSample } from '../track/circuit.js';

/** Deterministic RNG: the same seed gives the same world every run. */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** World units are ~0.55 m. */
export const METRES_PER_UNIT = 0.55;

/**
 * Build the surroundings from the centreline. Returns:
 * grandstand {x, y, rot, w, h}, tyreWalls [{x, y, r}],
 * trees [{x, y, r, seed}]. Pure and deterministic (seeded RNG, fixed
 * seed), so every run and every screenshot shows the same world.
 */
export function buildEnvironment(centreline, brakeZones) {
  const rnd = mulberry32(1337);
  const samples = centreline.samples;

  // Grandstand: WEST of the circuit, facing the track — same placement
  // as round 4, so the overview camera framing stays right.
  const west = nearestSample(centreline, 700, 1080, 0);
  const wp = pointAt(centreline, west.sample.s);
  const cx = 1690;
  const cy = 1150;
  const away =
    Math.hypot(wp.x - wp.nx * 330 - cx, wp.y - wp.ny * 330 - cy) >
    Math.hypot(wp.x + wp.nx * 330 - cx, wp.y + wp.ny * 330 - cy)
      ? -1
      : 1;
  const grandstand = {
    x: wp.x + wp.nx * 330 * away,
    y: wp.y + wp.ny * 330 * away,
    rot: wp.heading,
    w: 520,
    h: 300,
  };

  // Tyre walls: one stack outside each corner apex.
  const tyreWalls = brakeZones.map((z) => {
    const p = pointAt(centreline, z.cornerS + 40);
    const sideOut = p.curve > 0 ? 1 : -1;
    return {
      x: p.x + p.nx * sideOut * (TRACK_WIDTH / 2 + 64),
      y: p.y + p.ny * sideOut * (TRACK_WIDTH / 2 + 64),
      r: 36,
      seed: Math.floor(rnd() * 1e9),
    };
  });

  // Trees: rejection-sampled, clear of the track, the pit lane and the
  // grandstand. Infield and outfield both get trees — a real circuit is
  // not an empty lawn.
  const trees = [];
  const clearOfTrack = (x, y) => {
    for (let i = 0; i < samples.length; i += 4) {
      const dx = x - samples[i].x;
      const dy = y - samples[i].y;
      if (dx * dx + dy * dy < (TRACK_WIDTH / 2 + 85) ** 2) return false;
    }
    return true;
  };
  const pit = samples[0];
  const inPitArea = (x, y) => Math.abs(x - pit.x) < 620 && Math.abs(y - pit.y) < 190;
  let guard = 0;
  while (trees.length < 46 && guard++ < 4000) {
    const x = 120 + rnd() * 2960;
    const y = 120 + rnd() * 2060;
    if (!clearOfTrack(x, y)) continue;
    if (inPitArea(x, y)) continue;
    if (Math.hypot(x - grandstand.x, y - grandstand.y) < 400) continue;
    if (trees.some((t) => (t.x - x) ** 2 + (t.y - y) ** 2 < 130 ** 2)) continue;
    trees.push({ x, y, r: 24 + rnd() * 22, seed: Math.floor(rnd() * 1e9) });
  }

  return { grandstand, tyreWalls, trees };
}

/** Fill the world rect with the grass photo pattern (or a flat fallback).
 *  The rect is deliberately far bigger than the track: in chase/cockpit
 *  the camera looks along the track from its edge, and the far screen
 *  corners can sit ~900 units from the centreline — a tight rect shows
 *  black canvas at the corners. */
export function drawGround(ctx, grassPattern) {
  // Big enough that the textured grass covers the whole view in every
  // camera: the cockpit camera looks far ahead from a low point, and
  // the corners of its frame reach past a smaller rect (black corners
  // in the grid shot). The screen-space fill in drawWorld is the last
  // resort if a corner still falls outside this rect.
  if (grassPattern) {
    ctx.fillStyle = grassPattern;
    ctx.fillRect(-2600, -2600, 8400, 7400);
  } else {
    ctx.fillStyle = '#2e6b2a';
    ctx.fillRect(-2600, -2600, 8400, 7400);
  }
}

/** Top-down tree: soft shadow + dark-green canopy with leaf speckles. */
export function drawTree(ctx, t) {
  const rnd = mulberry32(t.seed);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(t.x + 7, t.y + 9, t.r * 0.95, t.r * 0.85, 0, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createRadialGradient(
    t.x - t.r * 0.25,
    t.y - t.r * 0.3,
    t.r * 0.1,
    t.x,
    t.y,
    t.r,
  );
  g.addColorStop(0, '#4a8f3d');
  g.addColorStop(0.65, '#35702c');
  g.addColorStop(1, '#24531e');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
  ctx.fill();
  // Leaf speckles: a few lighter dots so the canopy is not a flat disc.
  ctx.fillStyle = 'rgba(120,190,90,0.5)';
  for (let i = 0; i < 5; i++) {
    const a = rnd() * Math.PI * 2;
    const d = rnd() * t.r * 0.55;
    ctx.beginPath();
    ctx.arc(t.x + Math.cos(a) * d, t.y + Math.sin(a) * d, t.r * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#4a3220';
  ctx.beginPath();
  ctx.arc(t.x, t.y, Math.max(3, t.r * 0.09), 0, Math.PI * 2);
  ctx.fill();
}

export function drawTrees(ctx, trees) {
  for (const t of trees) drawTree(ctx, t);
}

/**
 * Top-down grandstand, drawn in its own rotated frame (rot = the
 * heading of the straight it faces): access road behind, dark roof slab
 * with the track name, a seat bowl of 5 rows of coloured speckles,
 * fascia and two floodlight masts at the front corners.
 */
export function drawGrandstand(ctx, gs) {
  const rnd = mulberry32(4242);
  ctx.save();
  ctx.translate(gs.x, gs.y);
  ctx.rotate(gs.rot);
  const w = gs.w;
  const h = gs.h;
  // Access road behind the stand.
  ctx.fillStyle = '#3a3d42';
  ctx.fillRect(-w / 2 - 30, -h / 2 - 46, w + 60, 26);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  for (let x = -w / 2 - 20; x < w / 2 + 40; x += 42) {
    ctx.fillRect(x, -h / 2 - 35, 22, 3);
  }
  // Roof slab.
  ctx.fillStyle = '#23262c';
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, 6);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Track name on the roof, along the stand.
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = '700 30px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MERIDIAN RING', 0, -h / 2 + 28);
  // Seat bowl: 5 rows of tiny seats, mostly grey with a scatter of
  // coloured spectators.
  const seatCols = ['#8a8f96', '#6b7a8d', '#a34a3a', '#c8a03a', '#4a6b8a'];
  const rowY0 = -h / 2 + 58;
  const rowH = (h - 76) / 5;
  for (let r = 0; r < 5; r++) {
    const y = rowY0 + r * rowH + rowH / 2;
    for (let x = -w / 2 + 16; x < w / 2 - 16; x += 11) {
      ctx.fillStyle = seatCols[Math.floor(rnd() * seatCols.length)];
      ctx.fillRect(x, y - 3, 6, 6);
    }
  }
  // Front fascia.
  ctx.fillStyle = '#3d4148';
  ctx.fillRect(-w / 2, h / 2 - 10, w, 10);
  // Floodlight masts at the two front corners.
  for (const cx of [-w / 2 + 10, w / 2 - 10]) {
    ctx.fillStyle = '#1a1c20';
    ctx.fillRect(cx - 2, h / 2, 4, 46);
    ctx.fillStyle = '#dfe3e8';
    ctx.fillRect(cx - 14, h / 2 + 44, 28, 8);
  }
  ctx.restore();
}

/** A tyre wall: 3 stacked rings, dark rubber with a pale rim and tread arcs. */
export function drawTyreWall(ctx, t) {
  const rnd = mulberry32(t.seed);
  for (let i = 2; i >= 0; i--) {
    const rr = 26 + i * 7;
    ctx.fillStyle = '#16181b';
    ctx.beginPath();
    ctx.arc(t.x, t.y, rr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 3;
    for (let k = 0; k < 5; k++) {
      const a0 = rnd() * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, rr - 4, a0, a0 + 0.7);
      ctx.stroke();
    }
  }
}
