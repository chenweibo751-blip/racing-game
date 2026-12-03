// ui/screens.js — the full-screen interfaces: garage, title and results.
// The garage is the "show your depth" shot: every system in the game is
// listed there, with the numbers that make the trade-offs real.

import { SETUPS, SYSTEMS, setupSummary, setupAdvice } from '../race/garage.js';
import { formatLapTime, formatClock, gapTo } from '../race/pitwall.js';

/** Draw the garage screen. Returns clickable button rects for main.js. */
export function drawGarage(ctx, W, H, setup, hover) {
  ctx.save();
  ctx.fillStyle = '#0d1117';
  ctx.fillRect(0, 0, W, H);
  // Subtle track outline watermark.
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.ellipse(W / 2, H - 60, 560, 130, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffd32a';
  ctx.font = 'bold 58px monospace';
  ctx.fillText('APEX GRIP', 48, 92);
  ctx.fillStyle = '#dfe4ea';
  ctx.font = '20px monospace';
  ctx.fillText('MERIDIAN RING  ·  3 LAPS  ·  6 CARS  ·  RAIN ON LAP 2', 50, 124);
  ctx.fillStyle = '#9aa5b1';
  ctx.font = '15px monospace';
  ctx.fillText('Grip, weather, fuel and tyres decide this race — set the car up, then race it.', 50, 150);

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
    ctx.font = 'bold 17px monospace';
    ctx.fillText(col.title, x, 196);
    col.options.forEach((opt, oi) => {
      const y = 214 + oi * 92;
      const selected =
        (col.key === 'aero' && setup.aero === opt.id) ||
        (col.key === 'tyres' && setup.tyres === opt.id) ||
        (col.key === 'fuel' && setup.fuel === opt.id);
      const isHover = hover && hover.x >= x && hover.x <= x + 300 && hover.y >= y && hover.y <= y + 78;
      ctx.fillStyle = selected ? 'rgba(255,211,42,0.16)' : isHover ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)';
      ctx.strokeStyle = selected ? '#ffd32a' : 'rgba(255,255,255,0.25)';
      ctx.lineWidth = selected ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(x, y, 300, 78, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = selected ? '#ffd32a' : '#fff';
      ctx.font = 'bold 16px monospace';
      ctx.fillText(opt.name, x + 14, y + 28);
      ctx.fillStyle = '#9aa5b1';
      ctx.font = '12px monospace';
      ctx.fillText(opt.desc, x + 14, y + 52);
      buttons.push({ key: col.key, id: opt.id, x, y, w: 300, h: 78 });
    });
  });

  // Systems list — the depth, written on the screen.
  const sx = 48;
  const sy = 520;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 17px monospace';
  ctx.fillText(`6 SYSTEMS IN THIS GAME`, sx, sy);
  SYSTEMS.forEach((s, i) => {
    const x = sx + (i % 3) * 330;
    const y = sy + 26 + Math.floor(i / 3) * 44;
    ctx.fillStyle = '#ffd32a';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(`▸ ${s.name}`, x, y);
    ctx.fillStyle = '#9aa5b1';
    ctx.font = '12px monospace';
    ctx.fillText(s.desc, x, y + 17);
  });

  // Pit-wall advice on the current setup.
  const advice = setupAdvice(setup);
  ctx.fillStyle = '#00a8ff';
  ctx.font = 'bold 14px monospace';
  advice.forEach((a, i) => ctx.fillText(`PIT WALL: ${a}`, 48, 668 + i * 20));

  // Race button.
  const bx = W - 330;
  const by = H - 108;
  const raceHover = hover && hover.x >= bx && hover.x <= bx + 280 && hover.y >= by && hover.y <= by + 64;
  ctx.fillStyle = raceHover ? '#ffd32a' : '#e8b90a';
  ctx.beginPath();
  ctx.roundRect(bx, by, 280, 64, 10);
  ctx.fill();
  ctx.fillStyle = '#111';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('▶  RACE  (Enter)', bx + 140, by + 42);
  ctx.textAlign = 'left';
  buttons.push({ key: 'race', id: 'race', x: bx, y: by, w: 280, h: 64 });

  ctx.fillStyle = '#57606f';
  ctx.font = '13px monospace';
  ctx.fillText('W A S D / arrows to drive · SPACE nitro · P pit · click a setup card to change it', 48, H - 24);
  ctx.restore();
  return buttons;
}

/** Draw the results screen after the finish. */
export function drawResults(ctx, W, H, race, standings, player) {
  ctx.save();
  ctx.fillStyle = 'rgba(5,8,12,0.88)';
  ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd32a';
  ctx.font = 'bold 54px monospace';
  ctx.fillText('🏁  RACE COMPLETE', W / 2, 96);
  const playerPos = standings.findIndex((s) => s.car.isPlayer) + 1;
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(
    playerPos === 1 ? 'YOU WIN — P1 at Meridian Ring!' : `You finished P${playerPos} of ${standings.length}`,
    W / 2,
    140,
  );
  ctx.font = '16px monospace';
  ctx.fillStyle = '#9aa5b1';
  ctx.fillText(
    `Race time ${formatClock(race.playerFinishTime || race.time)}   ·   Best lap ${formatLapTime(race.bestLap)}   ·   Nitro used ${player.nitro.used}/3`,
    W / 2,
    170,
  );
  // Classification table.
  const tx = W / 2 - 320;
  const ty = 220;
  ctx.textAlign = 'left';
  ctx.font = 'bold 18px monospace';
  ctx.fillStyle = '#fff';
  ctx.fillText('POS', tx, ty);
  ctx.fillText('DRIVER', tx + 80, ty);
  ctx.fillText('TIME / GAP', tx + 320, ty);
  ctx.fillText('PIT', tx + 520, ty);
  standings.forEach((s, i) => {
    const y = ty + 36 + i * 34;
    const isPlayer = s.car.isPlayer;
    ctx.fillStyle = isPlayer ? 'rgba(255,211,42,0.14)' : 'rgba(255,255,255,0.03)';
    ctx.fillRect(tx - 12, y - 24, 640, 30);
    ctx.fillStyle = isPlayer ? '#ffd32a' : '#fff';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`P${s.pos}`, tx, y);
    ctx.fillStyle = s.car.colour;
    ctx.fillText(`● ${s.car.name}  #${s.car.number}`, tx + 80, y);
    ctx.fillStyle = '#dfe4ea';
    const leader = standings[0].car;
    ctx.fillText(
      s.car.finished ? formatClock(s.car.finishTime) : s.car === leader ? 'LEADER' : gapTo(leader, s.car).label,
      tx + 320,
      y,
    );
    ctx.fillText(s.car.pitted ? 'YES' : '—', tx + 520, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#57606f';
  ctx.font = '14px monospace';
  ctx.fillText('Press R to race again · G for the garage', W / 2, H - 60);
  ctx.restore();
}
