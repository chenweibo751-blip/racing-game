// ui/hud.js — the heads-up display, drawn on the canvas so it is part of
// every screenshot: lap, position, speed, grip, fuel, tyres, nitro, gaps,
// weather, brake warnings and the pit-wall messages.

import { speedKmh, gearFor } from '../car/physics.js';
import { gripPercent } from '../track/grip.js';
import { tyreLife } from '../car/tyres.js';
import { fuelPercent } from '../car/fuel.js';
import { formatLapTime, formatClock, gapTo } from '../race/pitwall.js';

function panel(ctx, x, y, w, h, alpha = 0.82) {
  ctx.save();
  ctx.fillStyle = `rgba(10,14,20,${alpha})`;
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 8);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function bar(ctx, x, y, w, h, frac, colour, bg = 'rgba(255,255,255,0.14)') {
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(x, y, Math.max(0, w * Math.min(1, Math.max(0, frac))), h, 4);
  ctx.fill();
}

function label(ctx, x, y, text, size = 11, colour = '#9aa5b1') {
  ctx.fillStyle = colour;
  ctx.font = `bold ${size}px monospace`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

export function drawHud(ctx, W, H, hud) {
  const { race, player, rivals, weather, gripNow, brakeNext, miniMap } = hud;
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  // ── Top centre: lap / position / clock ──────────────────────────────
  panel(ctx, W / 2 - 210, 12, 420, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd32a';
  ctx.font = 'bold 30px monospace';
  ctx.fillText(`LAP ${Math.min(race.currentLap, race.totalLaps)}/${race.totalLaps}`, W / 2 - 120, 52);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px monospace';
  ctx.fillText(`P${hud.position}`, W / 2 + 10, 52);
  ctx.fillStyle = '#9aa5b1';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(formatClock(race.time), W / 2 + 120, 50);
  ctx.font = 'bold 11px monospace';
  ctx.fillStyle = '#9aa5b1';
  ctx.fillText(`BEST ${formatLapTime(race.bestLap)}`, W / 2 - 120, 68);
  ctx.fillText(`LAST ${formatLapTime(race.lastLap)}`, W / 2 + 120, 68);
  ctx.textAlign = 'left';

  // ── Top left: speed ─────────────────────────────────────────────────
  panel(ctx, 12, 12, 242, 108);
  label(ctx, 26, 34, 'SPEED');
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 54px monospace';
  ctx.fillText(String(Math.round(speedKmh(player.speed))), 24, 88);
  ctx.font = 'bold 16px monospace';
  ctx.fillStyle = '#9aa5b1';
  ctx.fillText('km/h', 138, 86);
  ctx.fillStyle = '#ffd32a';
  ctx.font = 'bold 20px monospace';
  ctx.fillText(`GEAR ${gearFor(player.speed)}`, 168, 52);
  // Throttle / brake bars.
  label(ctx, 26, 108, 'THR', 10);
  bar(ctx, 62, 99, 70, 8, player.throttle, '#4cd137');
  label(ctx, 140, 108, 'BRK', 10);
  bar(ctx, 176, 99, 42, 8, player.brake, '#e84118');

  // ── Top right: weather, grip, fuel, tyres, nitro ───────────────────
  panel(ctx, W - 262, 12, 250, 168);
  const rx = W - 248;
  label(ctx, rx, 34, `WEATHER  ${weather.stage}`);
  label(ctx, rx, 56, `GRIP  ${gripPercent(gripNow)}%`, 13, gripNow < 0.8 ? '#ff9f43' : '#4cd137');
  bar(ctx, rx + 92, 46, 140, 9, gripNow / 1.14, gripNow < 0.8 ? '#ff9f43' : '#4cd137');
  label(ctx, rx, 80, `FUEL  ${player.fuel.litres.toFixed(1)}L (${fuelPercent(player.fuel)}%)`, 13, '#fff');
  bar(ctx, rx, 86, 222, 9, player.fuel.litres / 60, '#00a8ff');
  label(ctx, rx, 112, `TYRES ${player.tyres.compound.name}  ${tyreLife(player.tyres)}% left`, 13, '#fff');
  bar(ctx, rx, 118, 222, 9, tyreLife(player.tyres) / 100, player.tyres.compound.colour);
  // Nitro charges.
  label(ctx, rx, 148, 'NITRO', 13, '#fff');
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < player.nitro.charges ? '#ff9f43' : 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.roundRect(rx + 62 + i * 30, 136, 24, 14, 3);
    ctx.fill();
  }
  label(ctx, rx, 170, hud.nitroHint, 10, '#ff9f43');

  // ── Bottom centre: brake warning + pit prompt ───────────────────────
  if (brakeNext) {
    panel(ctx, W / 2 - 260, H - 118, 520, 40, 0.88);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd32a';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(`⚠ BRAKE IN ${brakeNext.dist}m — ${brakeNext.name} · entry ${brakeNext.entrySpeed} km/h`, W / 2, H - 90);
    ctx.textAlign = 'left';
  }
  if (hud.pitPrompt) {
    panel(ctx, W / 2 - 260, H - 70, 520, 40, 0.88);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#00d2d3';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(hud.pitPrompt, W / 2, H - 43);
    ctx.textAlign = 'left';
  }

  // ── Bottom left: gaps + pit-wall messages ───────────────────────────
  panel(ctx, 12, H - 168, 340, 156);
  label(ctx, 26, H - 144, `GAP AHEAD  ${hud.gapAhead}`, 13, '#fff');
  label(ctx, 26, H - 122, `GAP BEHIND ${hud.gapBehind}`, 13, '#fff');
  label(ctx, 26, H - 100, hud.fuelHint, 11, '#00a8ff');
  label(ctx, 26, H - 82, hud.tyreHint, 11, '#ffd32a');
  ctx.fillStyle = '#fff';
  ctx.font = '11px monospace';
  let my = H - 58;
  for (const m of race.messages.slice(0, 3)) {
    ctx.fillStyle = m.kind === 'weather' ? '#00a8ff' : m.kind === 'pit' ? '#4cd137' : '#dfe4ea';
    ctx.fillText(m.text.slice(0, 40), 26, my);
    my += 16;
  }

  // ── Bottom right: mini-map ──────────────────────────────────────────
  if (miniMap) {
    const mw = 200;
    const mh = 132;
    const mx = W - mw - 12;
    const my0 = H - mh - 12;
    panel(ctx, mx, my0, mw, mh);
    label(ctx, mx + 10, my0 + 16, 'MERIDIAN RING', 10);
    ctx.save();
    ctx.translate(mx + 26, my0 + 22);
    ctx.scale(0.045, 0.045);
    ctx.beginPath();
    ctx.moveTo(miniMap.samples[0].x, miniMap.samples[0].y);
    for (const p of miniMap.samples) ctx.lineTo(p.x, p.y);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 26;
    ctx.stroke();
    for (const c of [...rivals, player]) {
      const px = c.phys.x;
      const py = c.phys.y;
      ctx.fillStyle = c.isPlayer ? '#ffd32a' : c.colour;
      ctx.beginPath();
      ctx.arc(px, py, c.isPlayer ? 58 : 42, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

/** Countdown lights overlay. */
export function drawCountdown(ctx, W, H, step) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fillRect(0, 0, W, H);
  const labels = ['3', '2', '1', 'GO!'];
  ctx.textAlign = 'center';
  ctx.fillStyle = step === 3 ? '#4cd137' : '#fff';
  ctx.font = 'bold 120px monospace';
  ctx.fillText(labels[step] || '', W / 2, H / 2 + 40);
  // Lights.
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i <= step ? '#e84118' : 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(W / 2 - 60 + i * 60, H / 2 - 90, 22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
