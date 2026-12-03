// ui/tower.js — the live positions tower: P1 to P6 with gaps, drawn on the
// canvas so it is part of every screenshot. It is the proof the field
// stays close: every gap is a live number, not a static label.
//
// ROUND 5 (2026-12-03): redrawn as a broadcast overlay — dark glass,
// white type, amber for the player. Same numbers, same layout.

import { gapToLeader } from '../race/pitwall.js';

/** Draw the positions tower at (x, y), width w. standings: [{car, pos}]. */
export function drawTower(ctx, x, y, w, standings, player) {
  const rowH = 26;
  const h = 34 + standings.length * rowH;
  ctx.save();
  ctx.fillStyle = 'rgba(10,12,16,0.88)';
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 6);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('POSITIONS — LIVE GAPS', x + 12, y + 20);
  const leader = standings[0] ? standings[0].car : null;
  standings.forEach((s, i) => {
    const ry = y + 34 + i * rowH;
    const isPlayer = s.car.isPlayer;
    if (isPlayer) {
      ctx.fillStyle = 'rgba(255,211,42,0.12)';
      ctx.fillRect(x + 4, ry - 15, w - 8, rowH - 2);
    }
    // Team-colour bar at the row's left edge.
    ctx.fillStyle = s.car.colour;
    ctx.fillRect(x + 4, ry - 15, 4, rowH - 2);
    ctx.fillStyle = isPlayer ? '#ffd32a' : '#fff';
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.fillText(`P${s.pos}`, x + 12, ry + 4);
    ctx.fillStyle = s.car.colour;
    ctx.beginPath();
    ctx.arc(x + 56, ry - 1, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isPlayer ? '#ffd32a' : '#dfe4ea';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(`${s.car.name}  #${s.car.number}`, x + 70, ry + 4);
    ctx.fillStyle = '#9aa3ad';
    ctx.font = '12px Arial, sans-serif';
    ctx.textAlign = 'right';
    // Every gap is timed at the leader's speed, so the tower and the HUD
    // gaps (derived from the same leader-gaps) can never disagree.
    const gap = i === 0 ? 'LEADER' : gapToLeader(leader, s.car).label;
    ctx.fillText(gap, x + w - 12, ry + 4);
    ctx.textAlign = 'left';
  });
  ctx.restore();
  return h;
}
