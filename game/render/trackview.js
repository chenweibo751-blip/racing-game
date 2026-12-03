// render/trackview.js — draws the world: grass, asphalt, curbs, start line,
// brake boards, pit lane, cars, skid marks and rain. Canvas 2D only.

import { TRACK_WIDTH, PIT } from '../track/circuit.js';
import { speedKmh } from '../car/physics.js';

let grassPattern = null;

function makeGrass(ctx) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#2c6b34';
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    const shade = 38 + Math.floor(Math.random() * 26);
    g.fillStyle = `rgb(${shade - 12},${shade + 34},${shade - 6})`;
    g.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  grassPattern = ctx.createPattern(c, 'repeat');
  return grassPattern;
}

function tracePath(ctx, samples) {
  ctx.beginPath();
  ctx.moveTo(samples[0].x, samples[0].y);
  for (let i = 1; i < samples.length; i++) ctx.lineTo(samples[i].x, samples[i].y);
  ctx.closePath();
}

/** Draw the whole world. view: {camX, camY, scale, width, height}. */
export function drawWorld(ctx, view, world) {
  const { centreline, brakeZones, cars, weather, particles, race } = world;
  const { samples, length } = centreline;
  ctx.save();
  ctx.translate(view.width / 2, view.height / 2);
  ctx.scale(view.scale, view.scale);
  ctx.translate(-view.camX, -view.camY);

  // Grass.
  if (!grassPattern) makeGrass(ctx);
  ctx.fillStyle = grassPattern;
  ctx.fillRect(view.camX - view.width, view.camY - view.height, view.width * 2, view.height * 2);

  // Runoff ring: a lighter gravel band around the asphalt.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  tracePath(ctx, samples);
  ctx.strokeStyle = '#8a7d5a';
  ctx.lineWidth = TRACK_WIDTH + 46;
  ctx.stroke();

  // Asphalt.
  tracePath(ctx, samples);
  ctx.strokeStyle = weather.wetness > 0.4 ? '#2e3238' : '#3a3f47';
  ctx.lineWidth = TRACK_WIDTH;
  ctx.stroke();

  // Asphalt texture: faint centre dashes.
  ctx.setLineDash([26, 34]);
  tracePath(ctx, samples);
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Edge lines.
  tracePath(ctx, samples);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Re-stroke asphalt slightly narrower to leave the white edge visible.
  tracePath(ctx, samples);
  ctx.strokeStyle = weather.wetness > 0.4 ? '#2e3238' : '#3a3f47';
  ctx.lineWidth = TRACK_WIDTH - 8;
  ctx.stroke();

  // Curbs on the corners: red/white blocks on the outside edge.
  drawCurbs(ctx, samples);

  // Pit lane (outside of the start straight).
  drawPitLane(ctx, centreline);

  // Start / finish line: checkered band across the track at s = 0.
  drawStartLine(ctx, centreline);

  // Brake boards before each corner.
  drawBrakeBoards(ctx, centreline, brakeZones);

  // Skid marks.
  drawParticles(ctx, particles);

  // Cars, worst first so the leader draws on top.
  const ordered = [...cars].sort((a, b) => (a.progress || 0) - (b.progress || 0));
  for (const car of ordered) {
    drawCar(ctx, { ...car, x: car.phys.x, y: car.phys.y, heading: car.phys.heading });
  }

  ctx.restore();

  // Rain streaks in screen space.
  if (weather.wetness > 0.15) drawRain(ctx, view, weather.wetness, world.time);
}

function drawCurbs(ctx, samples) {
  for (let i = 0; i < samples.length; i += 2) {
    const p = samples[i];
    if (!p.corner) continue;
    const side = p.curve > 0 ? 1 : -1; // outside of the corner
    const ex = p.x + p.nx * side * (TRACK_WIDTH / 2 + 8);
    const ey = p.y + p.ny * side * (TRACK_WIDTH / 2 + 8);
    ctx.fillStyle = (Math.floor(i / 2) % 2 === 0) ? '#e84118' : '#f5f6fa';
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.atan2(p.ny, p.nx));
    ctx.fillRect(-7, -4, 14, 8);
    ctx.restore();
  }
}

function drawPitLane(ctx, centreline) {
  const { samples } = centreline;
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
  ctx.strokeStyle = '#4a4f58';
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.stroke();
  // Pit boxes.
  const box = centreline.samples.find((p) => Math.abs(p.s - PIT.boxS) < 6) || samples[0];
  ctx.save();
  ctx.translate(box.x + box.nx * PIT.offset, box.y + box.ny * PIT.offset);
  ctx.rotate(Math.atan2(box.ny, box.nx));
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 15px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('PIT', 0, 5);
  ctx.restore();
}

function drawStartLine(ctx, centreline) {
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
  ctx.restore();
}

function drawBrakeBoards(ctx, centreline, brakeZones) {
  ctx.textAlign = 'center';
  for (const z of brakeZones) {
    const p = centreline.samples.reduce((best, q) => {
      const d = Math.abs(q.s - z.s);
      return d < Math.abs(best.s - z.s) ? q : best;
    }, centreline.samples[0]);
    const x = p.x + p.nx * (TRACK_WIDTH / 2 + 26);
    const y = p.y + p.ny * (TRACK_WIDTH / 2 + 26);
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#ffd32a';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.rect(-34, -13, 68, 26);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#111';
    ctx.font = 'bold 11px monospace';
    ctx.fillText(`BRAKE ${z.entrySpeed}`, 0, 4);
    ctx.restore();
  }
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.55;
    ctx.fillStyle = '#151515';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** One car: a top-down single-seater with livery, number and wing. */
export function drawCar(ctx, car) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.heading);
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 4, 26, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  // Rear wing.
  ctx.fillStyle = '#141414';
  ctx.fillRect(-24, -14, 6, 28);
  // Body.
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  ctx.roundRect(-23, -11, 44, 22, 7);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Nose.
  ctx.fillStyle = car.colour;
  ctx.beginPath();
  ctx.moveTo(21, -8);
  ctx.lineTo(30, 0);
  ctx.lineTo(21, 8);
  ctx.closePath();
  ctx.fill();
  // Cockpit + helmet.
  ctx.fillStyle = '#1e272e';
  ctx.beginPath();
  ctx.ellipse(-2, 0, 8, 6.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = car.helmet || '#fff';
  ctx.beginPath();
  ctx.arc(-2, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#111';
  for (const [wx, wy] of [[-14, -13], [-14, 13], [13, -13], [13, 13]]) {
    ctx.fillRect(wx - 5, wy - 3.5, 10, 7);
  }
  // Number.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(String(car.number), -12, 4);
  // Nitro flame.
  if (car.nitroActive) {
    ctx.fillStyle = '#ff9f43';
    ctx.beginPath();
    ctx.moveTo(-24, -6);
    ctx.lineTo(-38 - Math.random() * 10, 0);
    ctx.lineTo(-24, 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // Player marker.
  if (car.isPlayer) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.fillStyle = '#ffd32a';
    ctx.beginPath();
    ctx.moveTo(0, -34);
    ctx.lineTo(7, -24);
    ctx.lineTo(-7, -24);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

let rainDrops = [];
function drawRain(ctx, view, wetness, time) {
  if (rainDrops.length === 0) {
    for (let i = 0; i < 130; i++) {
      rainDrops.push({ x: Math.random(), y: Math.random(), len: 14 + Math.random() * 18, sp: 0.5 + Math.random() * 0.7 });
    }
  }
  ctx.save();
  ctx.strokeStyle = `rgba(180,200,220,${0.28 * wetness})`;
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

/** Speed lines when the player is flat out — speed you can see. */
export function drawSpeedLines(ctx, view, speed) {
  if (speed < 85) return;
  const n = Math.floor((speed - 85) / 6);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 380 + Math.random() * 160;
    const cx = view.width / 2 + Math.cos(a) * r;
    const cy = view.height / 2 + Math.sin(a) * r;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * 26, cy + Math.sin(a) * 26);
    ctx.stroke();
  }
  ctx.restore();
}
