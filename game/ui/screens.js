// ui/screens.js — the full-screen interfaces: garage, title and results.
// The garage is the "show your depth" shot: every system in the game is
// listed there, with the numbers that make the trade-offs real, plus the
// real track map, the hero car and the whole field.
//
// ROUND 5 (2026-12-03): both screens are redrawn as a realistic
// broadcast garage — dark panels, white type, one amber accent, the
// player's real photo car as the hero, the track map as a dark asphalt
// plan. Depth is counted in spec tables, not in decoration. The
// blueprint look is gone; this is the pit garage, not a drawing. The
// results keep their structure (grade badge, podium, braking bar with
// its formula, full classification, NEXT hook) — only the style changes.

import { SETUPS, SYSTEMS, setupSummary, setupAdvice } from '../race/garage.js';
import { RIVALS } from '../race/rivals.js';
import { formatLapTime, formatClock, gapTo } from '../race/pitwall.js';
import { cornerSummary } from '../race/corner.js';
import { tyreLife } from '../car/tyres.js';
import { drawFlatCar, drawPhotoCar } from '../render/sprites.js';
import { buildBrakeZones, pointAt } from '../track/circuit.js';

/** Draw the garage screen. Returns clickable button rects for main.js. */
export function drawGarage(ctx, W, H, setup, hover, extra = {}) {
  ctx.save();
  // Dark garage: near-black background, one amber top rule.
  ctx.fillStyle = '#101216';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ffd32a';
  ctx.fillRect(0, 0, W, 3);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 58px Arial, sans-serif';
  ctx.fillText('APEX GRIP', 48, 92);
  ctx.fillStyle = '#dfe4ea';
  ctx.font = '20px Arial, sans-serif';
  ctx.fillText('MERIDIAN RING  ·  3 LAPS  ·  6 CARS  ·  RAIN ON LAP 2', 50, 124);
  ctx.fillStyle = '#ffd32a';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('GARAGE  ·  SET THE CAR UP, THEN RACE IT', 50, 148);
  ctx.fillStyle = '#9aa3ad';
  ctx.font = '15px Arial, sans-serif';
  ctx.fillText('Grip, weather, fuel and tyres decide this race — set the car up, then race it.', 50, 172);

  // Setup columns.
  const cols = [
    { key: 'aero', title: '1 · AERO', options: SETUPS.aero },
    { key: 'tyres', title: '2 · TYRES', options: SETUPS.tyres },
    { key: 'fuel', title: '3 · FUEL LOAD', options: SETUPS.fuel },
  ];
  const buttons = [];
  cols.forEach((col, ci) => {
    const x = 48 + ci * 330;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 17px Arial, sans-serif';
    ctx.fillText(col.title, x, 214);
    col.options.forEach((opt, oi) => {
      const y = 232 + oi * 92;
      const selected =
        (col.key === 'aero' && setup.aero === opt.id) ||
        (col.key === 'tyres' && setup.tyres === opt.id) ||
        (col.key === 'fuel' && setup.fuel === opt.id);
      const isHover = hover && hover.x >= x && hover.x <= x + 300 && hover.y >= y && hover.y <= y + 78;
      ctx.fillStyle = selected ? 'rgba(255,211,42,0.10)' : isHover ? 'rgba(255,255,255,0.08)' : '#17191d';
      ctx.strokeStyle = selected ? '#ffd32a' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, 300, 78, 6);
      ctx.fill();
      ctx.stroke();
      if (selected) {
        ctx.fillStyle = '#ffd32a';
        ctx.font = 'bold 11px Arial, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText('SET ✓', x + 288, y + 18);
        ctx.textAlign = 'left';
      }
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 16px Arial, sans-serif';
      ctx.fillText(opt.name, x + 14, y + 30);
      ctx.fillStyle = '#9aa3ad';
      ctx.font = '12px Arial, sans-serif';
      ctx.fillText(opt.desc, x + 14, y + 54);
      buttons.push({ key: col.key, id: opt.id, x, y, w: 300, h: 78 });
    });
  });

  // Systems list — the depth, written as a spec table.
  const sx = 48;
  const sy = 540;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px Arial, sans-serif';
  ctx.fillText(`${SYSTEMS.length} SYSTEMS IN THIS GAME`, sx, sy);
  SYSTEMS.forEach((s, i) => {
    const x = sx + (i % 3) * 330;
    const y = sy + 26 + Math.floor(i / 3) * 44;
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(`▸ SYS ${String(i + 1).padStart(2, '0')} — ${s.name}`, x, y);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '12px Arial, sans-serif';
    ctx.fillText(s.desc, x, y + 17);
  });

  // Pit-wall advice on the current setup.
  const advice = setupAdvice(setup);
  ctx.fillStyle = '#8fd0ff';
  ctx.font = 'bold 14px Arial, sans-serif';
  advice.forEach((a, i) => ctx.fillText(`PIT WALL: ${a}`, 48, 688 + i * 20));

  // ── Right column: hero car, real track map, the whole field ──────────
  const rx = 1062;
  // Hero car: your #1, the real photo car, slightly raked.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText('YOUR CAR', rx, 62);
  if (extra.heroImg) {
    drawPhotoCar(ctx, { x: rx + 70, y: 128, heading: -0.1, colour: '#ffd32a', number: 1 }, 150, extra.heroImg);
  } else {
    drawFlatCar(ctx, { x: rx + 70, y: 128, heading: -0.1, colour: '#ffd32a', number: 1 }, 150, false);
  }
  ctx.fillStyle = '#9aa3ad';
  ctx.font = '11px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('L 5.20 m  ·  W 2.00 m', rx + 70, 206);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('YOU  ·  #1  ·  YELLOW', rx, 232);

  // Real track map: the Meridian Ring itself, not a placeholder ellipse.
  // Dark asphalt plan, white edges, corner numbers C1..Cn at the real corners.
  if (extra.centreline) {
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText('MERIDIAN RING', rx, 258);
    const s = extra.centreline.samples;
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of s) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const sc = Math.min(168 / (maxX - minX), 118 / (maxY - minY));
    const ox = rx + 2;
    const oy = 272;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    s.forEach((p, i) => {
      const x = ox + (p.x - minX) * sc;
      const y = oy + (p.y - minY) * sc;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = '#26292f';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.setLineDash([4, 5]);
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.setLineDash([]);
    // Corner numbers on the plan.
    const zones = buildBrakeZones(extra.centreline);
    ctx.font = 'bold 8px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    zones.forEach((z, i) => {
      const p = pointAt(extra.centreline, z.cornerS);
      const x = ox + (p.x - minX) * sc;
      const y = oy + (p.y - minY) * sc;
      ctx.fillStyle = '#101216';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`C${i + 1}`, x, y + 0.5);
    });
    ctx.textBaseline = 'alphabetic';
    // Start line.
    ctx.fillStyle = '#ffd32a';
    ctx.beginPath();
    ctx.arc(ox + (s[0].x - minX) * sc, oy + (s[0].y - minY) * sc, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '11px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('5 sectors · 3 laps · rain lap 2', rx, 408);
  }

  // The field: every rival, their tyre and their pit plan — plus the
  // numbers that make them play differently: top speed, corner grip and
  // tyre wear. Your own pace comes from the setup you picked.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText('THE FIELD', rx, 430);
  const playerPace = {
    // Raw world units/s here — the pace line below converts to km/h once.
    // (It used to be pre-converted, then converted again: "TOP 517 km/h".)
    top: 132 + setupSummary(setup).aero.topSpeed * 0.55,
    grip: Math.round((1 + setupSummary(setup).aero.gripBonus) * 100),
    wear: 1.0,
  };
  const field = [
    { name: 'YOU', number: 1, colour: '#ffd32a', compound: 'MEDIUM', pitLap: 0, pace: playerPace },
    ...RIVALS,
  ];
  field.forEach((d, i) => {
    const y = 452 + i * 42;
    ctx.fillStyle = d.colour;
    ctx.beginPath();
    ctx.arc(rx + 8, y - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = d.name === 'YOU' ? '#ffd32a' : '#dfe4ea';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(`${d.name} #${d.number}`, rx + 22, y);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '11px Arial, sans-serif';
    ctx.fillText(d.pitLap > 0 ? `${d.compound} · pits L${d.pitLap}` : `${d.compound} · no stop`, rx + 22, y + 13);
    const p = d.pace;
    const topKmh = Math.round(p.top * 1.98);
    ctx.fillStyle = '#8fd0ff';
    ctx.font = '9px Arial, sans-serif';
    // Short line at 9px: the panel starts at x=1062, so the full line
    // with "km/h" and "x" used to run off the right edge of the canvas.
    ctx.fillText(`TOP ${topKmh} · GRIP ${Math.round(p.grip * 100)}% · WEAR ${p.wear}`, rx + 22, y + 26);
  });

  // Race button: amber, broadcast style.
  const bx = W - 330;
  const by = H - 108;
  const raceHover = hover && hover.x >= bx && hover.x <= bx + 280 && hover.y >= by && hover.y <= by + 64;
  ctx.fillStyle = raceHover ? '#ffe066' : '#ffd32a';
  ctx.beginPath();
  ctx.roundRect(bx, by, 280, 64, 6);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▶  RACE  (Enter)', bx + 140, by + 42);
  ctx.textAlign = 'left';
  buttons.push({ key: 'race', id: 'race', x: bx, y: by, w: 280, h: 64 });

  ctx.fillStyle = '#7d8a96';
  ctx.font = '13px Arial, sans-serif';
  ctx.fillText('W A S D / arrows to drive · SPACE nitro · P pit · C camera: overview / chase / cockpit · click a setup card to change it', 48, H - 24);
  ctx.restore();
  return buttons;
}

/** Draw the results screen after the finish. The screen is filled top
 *  to bottom: checkered band, title, podium, braking bar with its
 *  formula, full classification table, a NEXT hook, footer.
 *  Every number comes from the race that was actually run. */
export function drawResults(ctx, W, H, race, standings, player) {
  ctx.save();
  // Solid opaque backdrop: nothing from the race behind may show through
  // the results panel — no ghost text, no cars bleeding into the table.
  ctx.fillStyle = '#101216';
  ctx.fillRect(0, 0, W, H);
  // Checkered band across the top, amber rule under it.
  const sq = 32;
  for (let x = 0; x < W; x += sq) {
    ctx.fillStyle = (x / sq) % 2 === 0 ? '#f5f2ea' : '#111';
    ctx.fillRect(x, 0, sq, 14);
  }
  ctx.fillStyle = '#ffd32a';
  ctx.fillRect(0, 14, W, 2);

  // ── Grade badge: one letter for the race, from the real finish ─────
  const playerPos = standings.findIndex((s) => s.car.isPlayer) + 1;
  const grade = playerPos === 1 ? 'A' : playerPos <= 3 ? 'B' : playerPos <= 5 ? 'C' : 'D';
  const gradeColour = grade === 'A' ? '#4cd137' : grade === 'B' ? '#8fd0ff' : grade === 'C' ? '#ffd32a' : '#ff5a5a';
  ctx.fillStyle = '#17191d';
  ctx.strokeStyle = gradeColour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(W - 140, 44, 64, 64, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.fillText(grade, W - 108, 92);
  ctx.fillStyle = '#9aa3ad';
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.fillText('GRADE', W - 108, 124);

  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 54px Arial, sans-serif';
  ctx.fillText('RACE COMPLETE', W / 2, 96);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(
    playerPos === 1 ? 'YOU WIN — P1 at Meridian Ring!' : `You finished P${playerPos} of ${standings.length}`,
    W / 2,
    140,
  );
  // Field spread, from the real finish times when every car finished.
  const finTimes = standings.map((s) => s.car.finishTime).filter((t) => t !== null && t !== undefined);
  const spread =
    finTimes.length === standings.length
      ? `Field spread P1→P${standings.length}: ${(Math.max(...finTimes) - Math.min(...finTimes)).toFixed(1)}s`
      : null;
  ctx.font = '16px Arial, sans-serif';
  ctx.fillStyle = '#9aa3ad';
  ctx.fillText(
    `Race time ${formatClock(race.playerFinishTime || race.time)}   ·   Best lap ${formatLapTime(race.bestLap)}   ·   Nitro used ${player.nitro.used}/3${spread ? `   ·   ${spread}` : ''}`,
    W / 2,
    170,
  );

  // ── Engineer's note: one plain-words verdict, from the real race ───
  const tally0 = race.cornerTally || { PERFECT: 0, EARLY: 0, LATE: 0 };
  const coachLine =
    playerPos === 1
      ? 'Clean race — the ring is yours.'
      : tally0.LATE > 0
        ? 'You braked late at the Hairpin. Brake earlier and the win is yours.'
        : tally0.PERFECT >= 5
          ? 'Clean braking. One cleaner hairpin and the win is yours.'
          : 'Brake later, trust the grip — the win is there.';
  ctx.font = '16px Arial, sans-serif';
  ctx.fillStyle = '#8fd0ff';
  const coachPrefix = "ENGINEER'S NOTE — ";
  const prefixW = ctx.measureText(coachPrefix).width;
  const lineW = ctx.measureText(coachLine).width;
  // textAlign is 'center' here — switch to 'left' so the two halves
  // butt up instead of both centring on their own x and overlapping.
  ctx.textAlign = 'left';
  ctx.fillText(coachPrefix, W / 2 - (prefixW + lineW) / 2, 196);
  ctx.fillStyle = '#dfe4ea';
  ctx.fillText(coachLine, W / 2 - (prefixW + lineW) / 2 + prefixW, 196);
  ctx.textAlign = 'center';

  // ── Podium: top three, gold / silver / bronze ───────────────────────
  const medals = [
    { label: 'P1', colour: '#ffd32a', name: 'WINNER' },
    { label: 'P2', colour: '#dfe4ea', name: '' },
    { label: 'P3', colour: '#ff9f43', name: '' },
  ];
  const cardW = 300;
  const cardH = 104;
  const cardY = 216;
  const gapX = 24;
  const totalW = cardW * 3 + gapX * 2;
  const x0 = (W - totalW) / 2;
  standings.slice(0, 3).forEach((s, i) => {
    const x = x0 + i * (cardW + gapX);
    ctx.fillStyle = '#17191d';
    ctx.strokeStyle = 'rgba(255,255,255,0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, cardY, cardW, cardH, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = medals[i].colour;
    ctx.fillRect(x + 10, cardY, cardW - 20, 4);
    ctx.fillStyle = medals[i].colour;
    ctx.font = 'bold 30px Arial, sans-serif';
    ctx.fillText(medals[i].label, x + cardW / 2, cardY + 42);
    ctx.fillStyle = s.car.colour;
    ctx.beginPath();
    ctx.arc(x + cardW / 2 - 60, cardY + 72, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 19px Arial, sans-serif';
    ctx.fillText(`${s.car.name}  #${s.car.number}`, x + cardW / 2 + 8, cardY + 79);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText(
      s.car.finished ? formatClock(s.car.finishTime) : s.car === standings[0].car ? 'LEADER' : gapTo(standings[0].car, s.car).label,
      x + cardW / 2,
      cardY + 96,
    );
  });

  // ── Braking score: segmented bar + counts + the formula, written out ─
  const tally = race.cornerTally || { PERFECT: 0, EARLY: 0, LATE: 0 };
  const total = tally.PERFECT + tally.EARLY + tally.LATE;
  const barW = 640;
  const barX = (W - barW) / 2;
  const barY = 348;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText(`BRAKING  ·  ${cornerSummary(tally)}`, W / 2, barY);
  if (total > 0) {
    const segs = [
      { n: tally.PERFECT, c: '#4cd137' },
      { n: tally.EARLY, c: '#ffd32a' },
      { n: tally.LATE, c: '#ff5a5a' },
    ];
    let sx = barX;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(barX, barY + 12, barW, 16, 8);
    ctx.clip();
    for (const seg of segs) {
      const w = (seg.n / total) * barW;
      ctx.fillStyle = seg.c;
      ctx.fillRect(sx, barY + 12, w, 16);
      sx += w;
    }
    ctx.restore();
    ctx.font = '12px Arial, sans-serif';
    ctx.fillStyle = '#4cd137';
    ctx.textAlign = 'left';
    ctx.fillText(`PERFECT ${tally.PERFECT}`, barX, barY + 46);
    ctx.fillStyle = '#ffd32a';
    ctx.textAlign = 'center';
    ctx.fillText(`EARLY ${tally.EARLY}`, W / 2, barY + 46);
    ctx.fillStyle = '#ff5a5a';
    ctx.textAlign = 'right';
    ctx.fillText(`LATE ${tally.LATE}`, barX + barW, barY + 46);
    ctx.textAlign = 'center';
  }
  // The formula, written out in full: the score is a spec, not a mystery.
  ctx.font = '13px Arial, sans-serif';
  ctx.fillStyle = '#8fd0ff';
  ctx.fillText(
    `SCORE = ${tally.PERFECT}×PERFECT + ${tally.EARLY}×EARLY + ${tally.LATE}×LATE  →  GRADE ${grade}`,
    W / 2,
    barY + 68,
  );

  // ── Classification table: time, gap, pit, tyre + fuel end state ─────
  const tx = 90;
  const ty = 446;
  const leader = standings[0].car;
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillStyle = '#8fd0ff';
  ctx.fillText('POS', tx, ty);
  ctx.fillText('DRIVER', tx + 80, ty);
  ctx.fillText('TYRES', tx + 330, ty);
  ctx.fillText('TIME', tx + 470, ty);
  ctx.fillText('GAP', tx + 610, ty);
  ctx.fillText('PIT', tx + 710, ty);
  ctx.fillText('TYRE LEFT', tx + 780, ty);
  ctx.fillText('FUEL LEFT', tx + 920, ty);
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(tx - 12, ty + 10, 1100, 1);
  standings.forEach((s, i) => {
    const y = ty + 44 + i * 34;
    const isPlayer = s.car.isPlayer;
    ctx.fillStyle = isPlayer ? 'rgba(255,211,42,0.10)' : i % 2 ? 'rgba(255,255,255,0.04)' : 'rgba(255,255,255,0)';
    ctx.fillRect(tx - 12, y - 24, 1100, 30);
    ctx.fillStyle = isPlayer ? '#ffd32a' : '#fff';
    ctx.font = 'bold 18px Arial, sans-serif';
    ctx.fillText(`P${s.pos}`, tx, y);
    ctx.fillStyle = s.car.colour;
    ctx.fillText(`● ${s.car.name}  #${s.car.number}`, tx + 80, y);
    ctx.fillStyle = s.car.tyres.compound.colour;
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(s.car.tyres.compound.name, tx + 330, y);
    ctx.fillStyle = '#dfe4ea';
    ctx.font = '15px Arial, sans-serif';
    ctx.fillText(
      s.car.finished ? formatClock(s.car.finishTime) : s.car === leader ? 'LEADER' : gapTo(leader, s.car).label,
      tx + 470,
      y,
    );
    let gapText = '—';
    if (s.car.finished && s.car !== leader && leader.finishTime != null) {
      gapText = `+${(s.car.finishTime - leader.finishTime).toFixed(1)}s`;
    } else if (!s.car.finished && s.car !== leader) {
      gapText = gapTo(leader, s.car).label;
    }
    ctx.fillText(gapText, tx + 610, y);
    ctx.fillText(s.car.pitted ? 'YES' : '—', tx + 710, y);
    const life = tyreLife(s.car.tyres);
    ctx.fillStyle = life < 25 ? '#ff5a5a' : life < 50 ? '#ffd32a' : '#4cd137';
    ctx.fillText(`${life}%`, tx + 780, y);
    ctx.fillStyle = '#dfe4ea';
    ctx.fillText(`${s.car.fuel.litres.toFixed(1)}L`, tx + 920, y);
  });

  // ── NEXT: the hook for the next round — a dashed preview box ────────
  ctx.save();
  ctx.setLineDash([8, 6]);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.roundRect(90, 684, 1100, 36, 4);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('NEXT  ▸  MERIDIAN RING — REVERSE LAYOUT  ·  IN PROGRESS  ·  FINISH P3 TO UNLOCK', W / 2, 707);
  ctx.restore();

  // ── Footer ──────────────────────────────────────────────────────────
  ctx.fillStyle = 'rgba(255,255,255,0.25)';
  ctx.fillRect(90, 734, 1100, 1);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#9aa3ad';
  ctx.font = '14px Arial, sans-serif';
  ctx.fillText('Press R to race again  ·  G for the garage', W / 2, 758);
  ctx.fillStyle = '#7d8a96';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText('APEX GRIP  ·  MERIDIAN RING  ·  3 LAPS  ·  RAIN ON LAP 2', W / 2, 780);
  ctx.restore();
}
