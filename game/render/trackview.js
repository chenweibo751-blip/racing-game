// render/trackview.js — draws the world as it looks: real grass, real
// asphalt, real cars. Canvas 2D only.
//
// ROUND 5 (2026-12-03): the blueprint sheet is gone — the user wants
// REALISTIC, and three switchable cameras:
//   overview — the whole circuit on one screen (as before)
//   chase    — P3, behind the player's car, road and rivals ahead
//   cockpit  — P1, first person; the world is drawn from just ahead of
//              the player's nose, the player car itself is hidden and
//              the dashboard is drawn by render/cockpit.js on top
// view: { camX, camY, scale, width, height, rot, ox, oy } — rot is the
// canvas rotation (chase/cockpit: rot = −π/2 − heading, so forward is
// up-screen), (ox, oy) is the screen point the camera centres on.
// screenPos() is the same transform in pure form, so the HUD, tags and
// floaters agree with what the world draw shows.
//
// The six cars are photorealistic sprites (assets/car-0..5.png, sliced
// from the user-approved sheet by tools/asset-prep.py); the flat vector
// car stays as a fallback if a sprite ever fails to load.

import { TRACK_WIDTH, PIT, pointAt } from '../track/circuit.js';
import { drawFlatCar, drawPhotoCar, CAR_SPRITE_INDEX } from './sprites.js';
import {
  buildEnvironment,
  drawGrandstand,
  drawTrees,
  drawTyreWall,
  drawGround,
  METRES_PER_UNIT,
} from './environment.js';

let environment = null;

/** The photo car is drawn this long (world units). */
export const CAR_SIZE = 120;

/** Fallback ground colour if the grass texture is not loaded. */
export const GROUND_COLOUR = '#2e6b2a';

/**
 * World point → screen point under a view. Pure, so it can be tested.
 * rot = 0 (and ox/oy unset) reproduces the old overview formula.
 */
export function screenPos(view, x, y) {
  const dx = x - view.camX;
  const dy = y - view.camY;
  const c = Math.cos(view.rot || 0);
  const s = Math.sin(view.rot || 0);
  const ox = view.ox !== undefined ? view.ox : view.width / 2;
  const oy = view.oy !== undefined ? view.oy : view.height / 2;
  return {
    x: ox + (dx * c - dy * s) * view.scale,
    y: oy + (dx * s + dy * c) * view.scale,
  };
}

function tracePath(ctx, samples) {
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].x, samples[i].y);
  ctx.closePath();
}

/** Draw the whole world. world: { centreline, brakeZones, cars,
 *  weather, particles, race, time, textures, keepOut, hidePlayer }.
 *  textures: { grassPattern, asphaltPattern, cars } (may be null). */
export function drawWorld(ctx, view, world) {
  const { centreline, brakeZones, cars, weather, particles, race } = world;
  const { samples, length } = centreline;
  if (!environment) environment = buildEnvironment(centreline, brakeZones);
  const textures = world.textures || {};
  const rot = view.rot || 0;

  // Screen-space ground fill FIRST: in the close cameras the frame's
  // corners can fall outside the world-space ground rect, and the
  // canvas underneath is black. Flat grass here is the fallback colour,
  // so a corner that escapes the textured rect reads as grass, never
  // as a black triangle.
  ctx.fillStyle = GROUND_COLOUR;
  ctx.fillRect(0, 0, view.width, view.height);

  ctx.save();
  const ox = view.ox !== undefined ? view.ox : view.width / 2;
  const oy = view.oy !== undefined ? view.oy : view.height / 2;
  ctx.translate(ox, oy);
  ctx.scale(view.scale, view.scale);
  ctx.rotate(rot);
  ctx.translate(-view.camX, -view.camY);

  // Ground: real grass, photo texture (flat green fallback).
  drawGround(ctx, textures.grassPattern);

  // Grandstand + trees sit UNDER the track band; tyre walls sit on top.
  drawGrandstand(ctx, environment.grandstand);
  drawTrees(ctx, environment.trees);

  // Track band: white edge rim, real asphalt, dashed centreline.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  tracePath(ctx, samples);
  ctx.strokeStyle = '#f2f2f2';
  ctx.lineWidth = TRACK_WIDTH + 14;
  ctx.stroke();
  tracePath(ctx, samples);
  ctx.strokeStyle = textures.asphaltPattern || '#3a3d42';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();
  // Wet sheen when it rains.
  if (weather.wetness > 0.4) {
    tracePath(ctx, samples);
    ctx.strokeStyle = 'rgba(8,20,40,0.30)';
    ctx.lineWidth = TRACK_WIDTH;
    ctx.stroke();
  }
  ctx.setLineDash([30, 40]);
  tracePath(ctx, samples);
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([]);

  // Direction chevrons on the straights.
  drawChevrons(ctx, samples);

  // Braking zones: a darker rubbered band before each corner, with a
  // dashed white centre line.
  for (const z of brakeZones) {
    const pts = [];
    for (let s = z.s; s < z.cornerS; s += 24) pts.push(pointAt(centreline, s));
    pts.push(pointAt(centreline, z.cornerS));
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = TRACK_WIDTH - 6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.setLineDash([16, 20]);
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Curbs on the corners: alternating red / white blocks.
  drawCurbs(ctx, samples);

  // Pit lane (outside of the start straight).
  drawPitLane(ctx, centreline, world.hideLabels);

  // Start / finish line: checkered band across the track.
  drawStartLine(ctx, centreline, world.hideLabels);

  // Start / finish gantry: two posts and a beam with the track name.
  drawGantry(ctx, centreline);

  // Brake boards before each corner.
  drawBrakeBoards(ctx, centreline, brakeZones);

  // Tyre walls on top of the band.
  for (const t of environment.tyreWalls) drawTyreWall(ctx, t);

  // Skid marks.
  drawParticles(ctx, particles);

  // Cars, worst first so the leader draws on top. In cockpit view the
  // player car is hidden (you are sitting in it).
  const ordered = [...cars].sort((a, b) => (a.progress || 0) - (b.progress || 0));
  const screenCars = [];
  for (const car of ordered) {
    const x = car.phys.x;
    const y = car.phys.y;
    if (!(world.hidePlayer && car.isPlayer)) {
      const img = textures.cars ? textures.cars[CAR_SPRITE_INDEX[car.number]] : null;
      drawCar(ctx, { ...car, x, y, heading: car.phys.heading }, img);
    }
    const sp = screenPos(view, x, y);
    if (sp.x < -120 || sp.x > view.width + 120 || sp.y < -120 || sp.y > view.height + 120) continue;
    if (world.hidePlayer && car.isPlayer) continue;
    screenCars.push({
      sx: sp.x,
      sy: sp.y,
      colour: car.colour,
      number: car.number,
      isPlayer: car.isPlayer,
    });
  }

  ctx.restore();

  // ── Screen-space pass: leader-line tags, floaters, rain ──
  // World-space text would shrink to ~7px at the overview scale, so
  // these are drawn after the transform, at fixed screen sizes.
  // Every car ALWAYS gets a tag: candidates spiral out at eight angles
  // and five radii, and a thin leader line ties the tag to its car —
  // round 3 dropped the player's #1 tag in the pack, which is fixed here.
  drawNumberTags(ctx, screenCars, view, race, world.keepOut);
  if (race.floaters) {
    for (const f of race.floaters) {
      const age = world.time - f.born;
      if (age < 0 || age > 2.2) continue;
      const sp = screenPos(view, f.x, f.y);
      const sx = sp.x;
      const sy = sp.y - age * 30 - 24;
      const colour = f.rating === 'PERFECT' ? '#4cd137' : f.rating === 'LATE' ? '#ff5a5a' : '#ffd32a';
      ctx.save();
      ctx.globalAlpha = 1 - age / 2.2;
      ctx.font = 'bold 14px Arial, sans-serif';
      ctx.textAlign = 'center';
      const w = ctx.measureText(f.text).width + 24;
      ctx.fillStyle = 'rgba(10,12,16,0.92)';
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(sx - w / 2, sy - 22, w, 26, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = colour;
      ctx.fillText(f.text, sx, sy - 4);
      ctx.restore();
    }
  }

  // Rain streaks in screen space.
  if (weather.wetness > 0.15) drawRain(ctx, view, weather.wetness, world.time);
}

/** Leader-line tags above the cars, in screen space. Never skips one. */
function drawNumberTags(ctx, screenCars, view, race, keepOutOverride) {
  const PW = 40;
  const PH = 22;
  const W = view.width;
  const H = view.height;
  // Keep-out rects: the HUD panels, so a tag never sits on a panel.
  // Overview defaults; chase/cockpit pass their own.
  const keepOut =
    keepOutOverride ||
    [
      { x: 12, y: 12, w: 230, h: 96 }, // big speed
      { x: W / 2 - 210, y: 12, w: 420, h: 84 }, // lap / position / time
      { x: W / 2 - 260, y: 106, w: 520, h: 36 }, // transient line
      { x: W - 262, y: 12, w: 250, h: 196 }, // positions tower
      { x: W - 212, y: H - 144, w: 200, h: 132 }, // mini-map
      { x: 12, y: H - 88, w: 560, h: 76 }, // diagnosis strip
    ];
  if (race.phase === 'countdown' && !keepOutOverride) {
    keepOut.push({ x: 12, y: H - 76, w: W - 24, h: 64 }); // grid lineup strip
    keepOut.push({ x: W / 2 - 130, y: 420, w: 260, h: 250 }); // lights + big number
  }
  const hits = (r, list) =>
    list.some(
      (o) => r.x < o.x + o.w + 6 && o.x < r.x + r.w + 6 && r.y < o.y + o.h + 6 && o.y < r.y + r.h + 6,
    );
  const placed = [];
  // Leader first (screenCars is worst-first), so the leader's tag wins
  // any collision.
  const ordered = [...screenCars].reverse();
  for (const sc of ordered) {
    let tag = null;
    const angles = [-90, -45, 0, 45, 90, 135, 180, -135];
    const radii = [38, 60, 86, 114, 146];
    outer: for (const r of radii) {
      for (const deg of angles) {
        const a = (deg * Math.PI) / 180;
        const cx = sc.sx + Math.cos(a) * r;
        const cy = sc.sy + Math.sin(a) * r;
        const rect = { x: cx - PW / 2, y: cy - PH / 2, w: PW, h: PH };
        if (rect.x < 4 || rect.y < 4 || rect.x + rect.w > W - 4 || rect.y + rect.h > H - 4) continue;
        if (hits(rect, placed) || hits(rect, keepOut)) continue;
        tag = { ...rect, cx, cy };
        break outer;
      }
    }
    // Last resort (should not happen with 6 cars): straight up, far out.
    if (!tag) {
      const cx = sc.sx;
      const cy = sc.sy - 170;
      tag = { x: cx - PW / 2, y: cy - PH / 2, w: PW, h: PH, cx, cy };
    }
    placed.push(tag);
    ctx.save();
    // Leader line: tag to car.
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tag.cx, tag.cy);
    ctx.lineTo(sc.sx, sc.sy);
    ctx.stroke();
    // Tag box: dark glass, thin white border — amber for the player.
    ctx.fillStyle = 'rgba(10,12,16,0.92)';
    ctx.strokeStyle = sc.isPlayer ? '#ffd32a' : 'rgba(255,255,255,0.75)';
    ctx.lineWidth = sc.isPlayer ? 2 : 1.5;
    ctx.beginPath();
    ctx.roundRect(tag.x, tag.y, PW, PH, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${sc.number}`, tag.cx, tag.cy + 1);
    ctx.restore();
    // Player marker: amber triangle above the tag.
    if (sc.isPlayer) {
      ctx.save();
      ctx.fillStyle = '#ffd32a';
      ctx.beginPath();
      ctx.moveTo(tag.cx, tag.y - 12);
      ctx.lineTo(tag.cx + 7, tag.y - 2);
      ctx.lineTo(tag.cx - 7, tag.y - 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawChevrons(ctx, samples) {
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let i = 0; i < samples.length; i += 14) {
    const p = samples[i];
    if (p.corner) continue;
    const h = Math.atan2(p.ny, p.nx);
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(h);
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawCurbs(ctx, samples) {
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i];
    if (!p.corner) continue;
    const side = p.curve > 0 ? 1 : -1; // outside of the corner
    const ex = p.x + p.nx * side * (TRACK_WIDTH / 2 + 10);
    const ey = p.y + p.ny * side * (TRACK_WIDTH / 2 + 10);
    // Red / white blocks, thin dark edge so they read on the grass.
    ctx.fillStyle = Math.floor(i / 2) % 2 === 0 ? '#d63031' : '#f5f6fa';
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.atan2(p.ny, p.nx));
    ctx.fillRect(-11, -6, 22, 12);
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    ctx.strokeRect(-11, -6, 22, 12);
    ctx.restore();
  }
}

function drawPitLane(ctx, centreline, hideLabels) {
  const { samples } = centreline;
  const lane = (style, width, dash) => {
    ctx.beginPath();
    let started = false;
    for (const p of samples) {
      if (p.s < PIT.entryS || p.s > PIT.exitS) continue;
      const x = p.x + p.nx * PIT.offset;
      const y = p.y + p.ny * PIT.offset;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  // Dark asphalt lane with a white edge and a dashed centre line.
  lane('#f2f2f2', 40);
  lane('#34383e', 34);
  lane('rgba(255,255,255,0.7)', 2, [14, 14]);
  // Pit boxes + label. The words are overview-only: in the close
  // cameras the box sits at the frame edge and the gantry beam and the
  // parked cars cut the letters in half ("LANE", "IT").
  if (hideLabels) return;
  const box = centreline.samples.find((p) => Math.abs(p.s - PIT.boxS) < 6) || samples[0];
  ctx.save();
  ctx.translate(box.x + box.nx * PIT.offset, box.y + box.ny * PIT.offset);
  ctx.rotate(Math.atan2(box.ny, box.nx));
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PIT', 0, 6);
  ctx.font = '13px Arial, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('PIT LANE', 0, -24);
  ctx.restore();
}

function drawStartLine(ctx, centreline, hideLabels) {
  const p = centreline.samples[0];
  const cols = 8;
  const rows = 2;
  const w = TRACK_WIDTH / cols;
  const h = 12;
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(p.ny, p.nx) + Math.PI / 2);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      ctx.fillStyle = (r + c) % 2 === 0 ? '#f5f6fa' : '#111';
      ctx.fillRect(-TRACK_WIDTH / 2 + c * w, -h + r * h, w, h);
    }
  }
  // White frame around the checkered band, so the line reads at a glance.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 3;
  ctx.strokeRect(-TRACK_WIDTH / 2, -h, TRACK_WIDTH, 2 * h);
  ctx.restore();
  // Label on the pit-lane side — overview only: in the close cameras
  // it lands half off the road edge and reads as a clipped fragment.
  if (hideLabels) return;
  ctx.save();
  const lx = p.x + p.nx * (TRACK_WIDTH / 2 + 120);
  const ly = p.y + p.ny * (TRACK_WIDTH / 2 + 120);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('S/F', lx, ly);
  ctx.restore();
}

function drawGantry(ctx, centreline) {
  const p = centreline.samples[0];
  const q = centreline.samples[1];
  const h = Math.atan2(q.y - p.y, q.x - p.x);
  const tx = Math.cos(h);
  const ty = Math.sin(h);
  const half = TRACK_WIDTH / 2 + 26;
  // Posts on both sides of the track: dark steel.
  for (const s of [-1, 1]) {
    ctx.fillStyle = '#1a1c20';
    ctx.fillRect(p.x + p.nx * s * (half + 8) - 8, p.y + p.ny * s * (half + 8) - 8, 16, 16);
  }
  // Beam across the track, 40 units PAST the line, so the grid (which
  // forms up behind the line) never sits under it. Dark plate, white
  // letters — a real gantry.
  const bx = p.x + tx * 40;
  const by = p.y + ty * 40;
  ctx.save();
  ctx.translate(bx, by);
  ctx.rotate(h + Math.PI / 2);
  ctx.fillStyle = '#14161a';
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(-half - 4, -13, half * 2 + 8, 26, 4);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MERIDIAN RING', 0, 1);
  ctx.restore();
}

function drawBrakeBoards(ctx, centreline, brakeZones) {
  ctx.textAlign = 'center';
  for (const z of brakeZones) {
    const p = centreline.samples.reduce((best, q) => {
      const d = Math.abs(q.s - z.s);
      return d < Math.abs(best.s - z.s) ? q : best;
    }, centreline.samples[0]);
    const x = p.x + p.nx * (TRACK_WIDTH / 2 + 44);
    const y = p.y + p.ny * (TRACK_WIDTH / 2 + 44);
    ctx.save();
    ctx.translate(x, y);
    // Two white posts, then a dark plate with white letters.
    ctx.fillStyle = '#e8eaed';
    ctx.fillRect(-26, 12, 6, 16);
    ctx.fillRect(20, 12, 6, 16);
    ctx.fillStyle = '#14161a';
    ctx.strokeStyle = 'rgba(255,255,255,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-38, -15, 76, 30, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(`BRAKE ${z.entrySpeed}`, 0, 4);
    ctx.restore();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const fade = Math.max(0, p.life / p.maxLife);
    if (p.kind === 'smoke') {
      // Tyre smoke: pale, growing, drifting — a drift you can see.
      ctx.globalAlpha = fade * 0.5;
      ctx.fillStyle = '#dfe4ea';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.6 - fade * 0.6), 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'spark') {
      // Off-track scrape: bright orange sparks.
      ctx.globalAlpha = fade;
      ctx.fillStyle = '#ff9f43';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * fade + 1, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'brake') {
      // Brake smoke: pale blue-grey, short-lived.
      ctx.globalAlpha = fade * 0.45;
      ctx.fillStyle = '#cfe0f0';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (1.4 - fade * 0.4), 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Skid mark: dark rubber on the asphalt.
      ctx.globalAlpha = fade * 0.35;
      ctx.fillStyle = '#0a0a0a';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

/** One car: photo sprite when available, flat vector car as fallback,
 *  with a nitro flame behind it when firing. */
export function drawCar(ctx, car, photoImg) {
  // Off-track scrape shakes the car, so the scrape reads without sound.
  const jx = car.phys.offTrack ? (Math.random() - 0.5) * 7 : 0;
  const jy = car.phys.offTrack ? (Math.random() - 0.5) * 7 : 0;
  const x = car.x + jx;
  const y = car.y + jy;
  if (car.nitroActive) {
    // Flat orange flame behind the car.
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(car.heading);
    ctx.fillStyle = '#ff9f43';
    ctx.beginPath();
    ctx.moveTo(-CAR_SIZE * 0.46, -CAR_SIZE * 0.10);
    ctx.lineTo(-CAR_SIZE * 0.46 - 24 - Math.random() * 14, 0);
    ctx.lineTo(-CAR_SIZE * 0.46, CAR_SIZE * 0.10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  if (photoImg) drawPhotoCar(ctx, { ...car, x, y }, CAR_SIZE, photoImg);
  else drawFlatCar(ctx, { ...car, x, y }, CAR_SIZE);
}

let rainDrops = [];
function drawRain(ctx, view, wetness, time) {
  if (rainDrops.length === 0) {
    for (let i = 0; i < 130; i++) {
      rainDrops.push({ x: Math.random(), y: Math.random(), len: 10 + Math.random() * 12, sp: 0.5 + Math.random() * 0.7 });
    }
  }
  ctx.save();
  // Short, faint streaks: in a still screenshot long bright lines read
  // as scratches on the grass, not rain.
  ctx.strokeStyle = `rgba(180,200,220,${0.20 * wetness})`;
  ctx.lineWidth = 1;
  for (const d of rainDrops) {
    const y = ((d.y + time * d.sp * 0.35) % 1) * view.height;
    const x = d.x * view.width + y * 0.18;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - d.len * 0.18, y + d.len);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Speed lines when the player is flat out — speed you can see.
 * Centred on the player's screen position (cx, cy); falls back to the
 * screen centre when no position is given.
 */
export function drawSpeedLines(ctx, view, speed, cx, cy) {
  if (speed < 60) return;
  const ox = cx !== undefined ? cx : view.width / 2;
  const oy = cy !== undefined ? cy : view.height / 2;
  const n = Math.floor((speed - 50) / 3);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3.5;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 340 + Math.random() * 220;
    const px = ox + Math.cos(a) * r;
    const py = oy + Math.sin(a) * r;
    const len = 40 + (speed - 60) * 0.5;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
    ctx.stroke();
  }
  ctx.restore();
}
