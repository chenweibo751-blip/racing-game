// ui/hud.js — the heads-up display, drawn on the canvas so it is part of
// every screenshot.
//
// ROUND 5 (2026-12-03): the HUD is redrawn as a realistic broadcast
// overlay — dark glass panels, white type, one amber accent, sans-serif.
// The five elements stay (big speed / lap-position-time / standings
// tower / mini-map / one diagnosis strip), because that structure is the
// lesson, not the look. Weather, fuel, tyres and nitro live in the strip
// and only turn yellow or red when a value is critical. The brake board
// is a single transient line under the top-centre panel (brake warning
// first, then the corner toast, then the pit prompt — one line at a
// time). The pit-wall radio is at most two lines, inside the strip. No
// throttle / brake bars, no slipstream pill, no separate weather panel.
//
// The layout adapts to the camera: overview keeps the full five, chase
// moves the speed to the bottom right and the map to the bottom left,
// cockpit drops the speed panel entirely (the dashboard in
// render/cockpit.js IS the speed element) and shrinks the rest. The
// camera pill ("CAM · CHASE — C to change") rides in the top-centre
// panel in every view, and the garage explains the C key.

import { speedKmh, gearFor } from '../car/physics.js';
import { gripPercent } from '../track/grip.js';
import { tyreLife } from '../car/tyres.js';
import { formatLapTime, formatClock } from '../race/pitwall.js';
import { drawTower } from './tower.js';

/** Broadcast panel: dark glass, thin pale frame, soft corners. */
function panel(ctx, x, y, w, h) {
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,16,0.85)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function label(ctx, x, y, text, size = 11, colour = '#9aa3ad') {
  ctx.fillStyle = colour;
  ctx.font = `bold ${size}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}

const CAM_NAMES = { overview: 'OVERVIEW', chase: 'CHASE', cockpit: 'COCKPIT' };

export function drawHud(ctx, W, H, hud, view = 'overview') {
  const { race, player, rivals, weather, gripNow, brakeNext, miniMap } = hud;
  ctx.save();
  ctx.textBaseline = 'alphabetic';

  if (view === 'overview') {
    // ── (1) Top left: big speed ───────────────────────────────────────
    panel(ctx, 12, 12, 230, 96);
    label(ctx, 26, 34, 'SPEED');
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText(String(Math.round(speedKmh(player.speed))), 24, 88);
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillStyle = '#9aa3ad';
    ctx.fillText('km/h', 138, 86);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(`GEAR ${gearFor(player.speed)}`, 168, 52);

    // ── (2) Top centre: lap / position / clock / sector ───────────────
    drawTopCentre(ctx, W, hud, 12, 420, 84, view);
    drawTransient(ctx, W, hud, brakeNext, 106);

    // ── (3) Top right: live positions tower ───────────────────────────
    if (hud.standings) drawTower(ctx, W - 262, 12, 250, hud.standings, player);

    // ── (4) Bottom right: mini-map ────────────────────────────────────
    if (miniMap) drawMiniMap(ctx, W - 212, H - 144, 200, 132, miniMap, rivals, player);

    // ── (5) Bottom left: diagnosis strip ──────────────────────────────
    drawDiagnosis(ctx, W, H, hud, 12, H - 88, 560, 76);
  } else if (view === 'chase') {
    // ── (1) Bottom right: big speed ───────────────────────────────────
    panel(ctx, W - 262, H - 110, 250, 98);
    label(ctx, W - 248, H - 88, 'SPEED');
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 54px Arial, sans-serif';
    ctx.fillText(String(Math.round(speedKmh(player.speed))), W - 250, H - 26);
    ctx.font = 'bold 16px Arial, sans-serif';
    ctx.fillStyle = '#9aa3ad';
    ctx.fillText('km/h', W - 136, H - 28);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px Arial, sans-serif';
    ctx.fillText(`GEAR ${gearFor(player.speed)}`, W - 106, H - 70);

    // ── (2) Top centre: compact lap / position / clock ────────────────
    drawTopCentre(ctx, W, hud, 12, 380, 64, view);
    drawTransient(ctx, W, hud, brakeNext, 84);

    // ── (3) Top right: live positions tower ───────────────────────────
    if (hud.standings) drawTower(ctx, W - 262, 12, 250, hud.standings, player);

    // ── (4) Bottom left: mini-map ─────────────────────────────────────
    if (miniMap) drawMiniMap(ctx, 12, H - 132, 180, 120, miniMap, rivals, player);

    // ── (5) Bottom centre: diagnosis strip ────────────────────────────
    // 76 tall at H-88, same as overview: values + two radio lines fit
    // inside the panel with room (60 tall clipped the second line).
    drawDiagnosis(ctx, W, H, hud, W / 2 - 280, H - 88, 560, 76);
  } else {
    // ── cockpit: the dashboard IS element (1) ─────────────────────────
    // ── (2) Top centre: compact lap / position / clock ────────────────
    drawTopCentre(ctx, W, hud, 12, 380, 64, view);
    drawTransient(ctx, W, hud, brakeNext, 84);

    // ── (3) Top right: live positions tower (narrower) ────────────────
    if (hud.standings) drawTower(ctx, W - 232, 12, 220, hud.standings, player);

    // ── (4) Top left: mini-map (small, above the dash) ───────────────
    if (miniMap) drawMiniMap(ctx, 12, 12, 170, 110, miniMap, rivals, player);

    // ── (5) Slim diagnosis line just above the dashboard ──────────────
    drawDiagnosis(ctx, W, H, hud, W / 2 - 300, 470, 600, 34, true);
  }

  ctx.restore();
}

/** Top-centre panel: lap / position / clock / best-last / sector, plus
 *  the camera pill. h 84 = full (overview), 64 = compact (chase/cockpit). */
function drawTopCentre(ctx, W, hud, y, w, h, view) {
  const { race } = hud;
  const x = W / 2 - w / 2;
  panel(ctx, x, y, w, h);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 30px Arial, sans-serif';
  ctx.fillText(`LAP ${Math.min(race.currentLap, race.totalLaps)}/${race.totalLaps}`, W / 2 - 110, y + 40);
  ctx.fillText(`P${hud.position}`, W / 2 + 10, y + 40);
  ctx.fillStyle = '#9aa3ad';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText(formatClock(race.time), W / 2 + 118, y + 38);
  if (h >= 84) {
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillStyle = '#9aa3ad';
    ctx.fillText(`BEST ${formatLapTime(race.bestLap)}`, W / 2 - 120, y + 56);
    ctx.fillText(`LAST ${formatLapTime(race.lastLap)}`, W / 2 + 120, y + 56);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(`SECTOR ${hud.sectorName}  ·  LAP ${formatLapTime(hud.lapTime)}`, W / 2, y + 78);
  } else {
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillStyle = '#8fd0ff';
    ctx.fillText(`BEST ${formatLapTime(race.bestLap)}  ·  LAST ${formatLapTime(race.lastLap)}`, W / 2, y + 56);
  }
  // Camera pill: top-right corner of the panel.
  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffd32a';
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.fillText(`CAM · ${CAM_NAMES[view]}  [C]`, x + w - 10, y + 14);
  ctx.textAlign = 'left';
}

/** Transient line under the top centre: ONE line at a time.
/// Priority: brake warning, then the corner toast, then the pit prompt. */
function drawTransient(ctx, W, hud, brakeNext, y) {
  const transient = brakeNext
    ? { text: `⚠ BRAKE IN ${brakeNext.dist}m — ${brakeNext.name} · entry ${brakeNext.entrySpeed} km/h`, colour: '#ffd32a', size: 19 }
    : hud.cornerToast
      ? {
          text:
            hud.cornerToast.rating === 'PERFECT'
              ? `✓ PERFECT BRAKING — ${hud.cornerToast.name} · in at ${hud.cornerToast.speed} km/h (target ${hud.cornerToast.target})`
              : hud.cornerToast.rating === 'LATE'
                ? `✗ LATE — ${hud.cornerToast.name} · in at ${hud.cornerToast.speed} km/h, target ${hud.cornerToast.target}: brake earlier`
                : `~ EARLY — ${hud.cornerToast.name} · in at ${hud.cornerToast.speed} km/h, target ${hud.cornerToast.target}: time lost`,
          colour: hud.cornerToast.rating === 'PERFECT' ? '#4cd137' : hud.cornerToast.rating === 'LATE' ? '#ff5a5a' : '#ffd32a',
          size: 15,
        }
      : hud.pitPrompt
        ? { text: hud.pitPrompt, colour: '#8fd0ff', size: 17 }
        : null;
  if (!transient) return;
  panel(ctx, W / 2 - 260, y, 520, 36);
  ctx.textAlign = 'center';
  ctx.fillStyle = transient.colour;
  ctx.font = `bold ${transient.size}px Arial, sans-serif`;
  ctx.fillText(transient.text, W / 2, y + 24);
  ctx.textAlign = 'left';
}

/** Mini-map: the circuit outline with the six dots. */
function drawMiniMap(ctx, x, y, w, h, miniMap, rivals, player) {
  panel(ctx, x, y, w, h);
  label(ctx, x + 10, y + 16, 'MERIDIAN RING', 10);
  ctx.save();
  ctx.translate(x + 26, y + 22);
  ctx.scale(0.045, 0.045);
  ctx.beginPath();
  ctx.moveTo(miniMap.samples[0].x, miniMap.samples[0].y);
  for (const p of miniMap.samples) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.8)';
  ctx.lineWidth = 26;
  ctx.stroke();
  for (const c of [...rivals, player]) {
    ctx.fillStyle = c.isPlayer ? '#ffd32a' : c.colour;
    ctx.beginPath();
    ctx.arc(c.phys.x, c.phys.y, c.isPlayer ? 58 : 42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Diagnosis strip: one line of values (a value turns yellow/red only
 *  when critical), then at most two lines of pit-wall radio. slim =
 *  values only, no radio (cockpit: the radio rides the transient line). */
function drawDiagnosis(ctx, W, H, hud, x, y, w, h, slim = false) {
  const { race, player, weather, gripNow } = hud;
  panel(ctx, x, y, w, h);
  const fuelL = player.fuel.litres;
  const tyrePct = tyreLife(player.tyres);
  const values = [
    { text: `FUEL ${fuelL.toFixed(1)}L`, colour: fuelL < 8 ? '#ff5a5a' : fuelL < 15 ? '#ffd32a' : '#fff' },
    { text: `TYRES ${player.tyres.compound.name} ${tyrePct}%`, colour: tyrePct < 15 ? '#ff5a5a' : tyrePct < 30 ? '#ffd32a' : '#fff' },
    { text: `NITRO ×${player.nitro.charges}`, colour: player.nitro.charges === 0 ? '#9aa3ad' : '#fff' },
    { text: `GRIP ${gripPercent(gripNow)}%`, colour: gripNow < 0.8 ? '#ffd32a' : '#fff' },
    { text: weather.stage, colour: weather.stage === 'WET' ? '#8fd0ff' : '#fff' },
  ];
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'left';
  let vx = x + 14;
  values.forEach((v, i) => {
    ctx.fillStyle = v.colour;
    ctx.fillText(v.text, vx, y + (slim ? 22 : 24));
    vx += ctx.measureText(v.text).width + (i < values.length - 1 ? 22 : 0);
    if (i < values.length - 1) {
      ctx.fillStyle = '#7d8a96';
      ctx.fillText('·', vx - 14, y + (slim ? 22 : 24));
    }
  });
  if (!slim) {
    // Radio: last two messages, one line each.
    ctx.font = '11px Arial, sans-serif';
    let my = y + 44;
    for (const m of race.messages.slice(0, 2)) {
      ctx.fillStyle = m.kind === 'weather' ? '#8fd0ff' : m.kind === 'pit' ? '#fff' : '#9aa3ad';
      ctx.fillText(m.text.slice(0, 64), x + 14, my);
      my += 16;
    }
  }
}

/** Starting-grid lineup strip: the six drivers in grid order. */
export function drawGridLineup(ctx, W, H, cars) {
  const stripH = 64;
  const y = H - stripH - 12;
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,16,0.9)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(12, y, W - 24, stripH, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('STARTING GRID — 6 CARS', 26, y + 24);
  const order = [...cars];
  const colW = (W - 260) / 6;
  order.forEach((c, i) => {
    const x = 250 + i * colW;
    ctx.fillStyle = c.colour;
    ctx.beginPath();
    ctx.arc(x, y + 32, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = c.isPlayer ? '#ffd32a' : '#fff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(`P${i + 1} ${c.name} #${c.number}`, x + 14, y + 37);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '11px Arial, sans-serif';
    ctx.fillText(c.isPlayer ? 'YOU' : `${c.compound || ''}`, x + 14, y + 54);
  });
  ctx.restore();
}

/**
 * Countdown lights overlay. lighten: 0..1, how much of the track shows
 * through (the grid shot is lighter so the cars stay visible).
 * opts: { lightsY, numY } — cockpit puts the lights higher, above the
 * dashboard, so the wheel never covers them.
 */
export function drawCountdown(ctx, W, H, step, lighten = 0, opts = {}) {
  ctx.save();
  ctx.fillStyle = `rgba(0,0,0,${0.45 - lighten * 0.27})`;
  ctx.fillRect(0, 0, W, H);
  const labels = ['3', '2', '1', 'GO!'];
  ctx.textAlign = 'center';
  const lightsY = opts.lightsY !== undefined ? opts.lightsY : 505;
  const numY = opts.numY !== undefined ? opts.numY : 625;
  const numSize = lighten > 0 ? 76 : 120;
  // Start-sequence label above the bar — 68px clear of the panel top,
  // so the letters never touch its frame (52px looked half-covered).
  // 13px, near-solid white, dark shadow: the old 11px at 0.75 alpha was
  // unreadable against the cars and grass behind it.
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.shadowColor = 'rgba(0,0,0,0.85)';
  ctx.shadowBlur = 5;
  ctx.fillText('START LIGHTS — SEQ 3 · 2 · 1 · GO', W / 2, lightsY - 68);
  ctx.shadowBlur = 0;
  // Lights bar: dark glass panel, pale frame.
  ctx.fillStyle = 'rgba(10,12,16,0.9)';
  ctx.strokeStyle = 'rgba(255,255,255,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(W / 2 - 130, lightsY - 42, 260, 84, 6);
  ctx.fill();
  ctx.stroke();
  ctx.shadowColor = step === 3 ? '#4cd137' : '#fff';
  ctx.shadowBlur = 26;
  ctx.fillStyle = step === 3 ? '#4cd137' : '#fff';
  ctx.font = `bold ${numSize}px Arial, sans-serif`;
  ctx.fillText(labels[step] || '', W / 2, numY);
  ctx.shadowBlur = 0;
  // Lights: F1 style — they light up one by one, and at GO they ALL go
  // out at the same instant. Step 3 is GO, so no light is lit.
  for (let i = 0; i < 3; i++) {
    const lit = step < 3 && i <= step;
    if (lit) {
      ctx.shadowColor = '#ff3b30';
      ctx.shadowBlur = 18;
    }
    ctx.fillStyle = lit ? '#ff3b30' : 'rgba(255,255,255,0.2)';
    ctx.beginPath();
    ctx.arc(W / 2 - 60 + i * 60, lightsY, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
}
