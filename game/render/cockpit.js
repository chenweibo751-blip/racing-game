// render/cockpit.js — the P1 first-person cockpit overlay (ROUND 5).
// Drawn AFTER the world and the HUD, on top of the road: dashboard
// band, a steering wheel that turns with the player's steering input,
// a digital cluster (speed / gear / RPM bar), windscreen pillars and a
// rear-view mirror. The dashboard IS the speed element — it counts as
// one of the five HUD elements, it does not add a sixth.
//
// Layout (1280×800): the dash band covers y 512–800; the wheel centre
// is (640, 668) with r 148; the speed/gear cluster sits just above the
// wheel at y ~360–466 — lifted 44px from the round-5 spot (and 20px
// more than the round-6 fix), so the digits end a full 30px above the
// cockpit diagnosis strip (y 470–504) and nothing is ever covered, and
// the "km/h" / "GEAR" labels are solid white so they read on grass.

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} W - canvas width
 * @param {number} H - canvas height
 * @param {Object} o - { speedKmh, gear, rpm01, steer, nitro, fuelL, tyrePct }
 */
export function drawCockpit(ctx, W, H, o) {
  ctx.save();

  // ── Windscreen pillars (top corners, sloping down to the dash) ──
  ctx.fillStyle = '#0d0f12';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(96, 0);
  ctx.lineTo(150, 512);
  ctx.lineTo(0, 512);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(W, 0);
  ctx.lineTo(W - 96, 0);
  ctx.lineTo(W - 150, 512);
  ctx.lineTo(W, 512);
  ctx.closePath();
  ctx.fill();
  // Pillar highlight (sun edge).
  ctx.strokeStyle = 'rgba(255,255,255,0.10)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 0);
  ctx.lineTo(150, 512);
  ctx.moveTo(W - 96, 0);
  ctx.lineTo(W - 150, 512);
  ctx.stroke();

  // ── Rear-view mirror (top centre): dark glass, thin frame ──
  const mx = W / 2 - 120;
  ctx.fillStyle = '#05070a';
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(mx, 16, 240, 48, 6);
  ctx.fill();
  ctx.stroke();
  // A hint of reflection: a pale diagonal streak.
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(mx + 40, 58);
  ctx.lineTo(mx + 110, 22);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(mx + 120, 58);
  ctx.lineTo(mx + 180, 22);
  ctx.stroke();

  // ── Digital cluster, above the wheel ──
  // Track-side boards (BRAKE 66/67/68) and rivals can pass behind the
  // cluster in cockpit view, so every cluster label is drawn with a
  // dark outline first — white-on-white text (a board behind GEAR) can
  // never jumble the reading. The outline is thin on the small labels
  // so it never closes a letter up.
  const textOutlined = (text, x, y, lw) => {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(8,10,12,0.9)';
    ctx.lineWidth = lw;
    ctx.strokeText(text, x, y);
    ctx.fillText(text, x, y);
    ctx.restore();
  };
  // RPM bar: 20 segments, green → amber → red.
  const rpmX0 = W / 2 - 200;
  const rpmW = 400;
  const rpmY = 360;
  const lit = Math.round((o.rpm01 || 0) * 20);
  for (let i = 0; i < 20; i++) {
    const x = rpmX0 + (i * rpmW) / 20 + 2;
    const w = rpmW / 20 - 4;
    ctx.fillStyle =
      i < lit ? (i < 12 ? '#2ecc71' : i < 17 ? '#f5b301' : '#e84118') : 'rgba(255,255,255,0.12)';
    ctx.fillRect(x, rpmY, w, 12);
  }
  // Big speed + gear, centred. The "km/h" sits right of the digits,
  // the gear right of that — nothing lands on the wheel rim.
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 64px Arial, sans-serif';
  textOutlined(`${Math.round(o.speedKmh)}`, W / 2 - 52, 440, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 20px Arial, sans-serif';
  ctx.textAlign = 'left';
  textOutlined('km/h', W / 2 + 14, 432, 3);
  ctx.fillStyle = '#ffd32a';
  ctx.font = '700 56px Arial, sans-serif';
  ctx.textAlign = 'center';
  textOutlined(`${o.gear}`, W / 2 + 118, 440, 5);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 16px Arial, sans-serif';
  textOutlined('GEAR', W / 2 + 118, 466, 3);

  // ── Dashboard band ──
  const dg = ctx.createLinearGradient(0, 512, 0, H);
  dg.addColorStop(0, '#1a1c20');
  dg.addColorStop(1, '#08090b');
  ctx.fillStyle = dg;
  ctx.fillRect(0, 512, W, H - 512);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 512.5);
  ctx.lineTo(W, 512.5);
  ctx.stroke();
  // Dash vent slits.
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  for (let i = 0; i < 5; i++) ctx.fillRect(120 + i * 26, 540, 14, 5);
  for (let i = 0; i < 5; i++) ctx.fillRect(W - 120 - (i + 1) * 26 + 12, 540, 14, 5);

  // Dash readouts: fuel left, tyre right, nitro charges centre-left.
  ctx.font = '700 22px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`FUEL ${o.fuelL.toFixed(1)} L`, 60, 760);
  ctx.textAlign = 'right';
  ctx.fillText(`TYRE ${Math.round(o.tyrePct)}%`, W - 60, 760);
  // Nitro charges: 3 dots left of the wheel.
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText('NITRO', 60, 700);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i < (o.nitro || 0) ? '#ff9f43' : 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.arc(60 + i * 30 + 8, 724, 9, 0, Math.PI * 2);
    ctx.fill();
  }
  // DRS / brake hint right of the wheel.
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = '700 16px Arial, sans-serif';
  ctx.fillText('C — CHANGE VIEW', W - 60, 700);

  // ── Steering wheel: rotates with the steering input ──
  const cx = W / 2;
  const cy = 668;
  const R = 148;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((o.steer || 0) * 0.85);
  // Rim: thick dark ring with a pale top edge — light enough to read
  // against the dashboard behind it.
  ctx.strokeStyle = '#2c3038';
  ctx.lineWidth = 26;
  ctx.beginPath();
  ctx.arc(0, 0, R - 13, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, R - 26, Math.PI * 1.15, Math.PI * 1.85);
  ctx.stroke();
  // Yellow marker at the top of the wheel.
  ctx.fillStyle = '#ffd32a';
  ctx.fillRect(-10, -R - 2, 20, 12);
  // Three spokes.
  ctx.fillStyle = '#1e2126';
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillRect(-13, -R + 20, 26, R - 46);
  ctx.restore();
  ctx.save();
  ctx.rotate(Math.PI / 2 + (Math.PI * 2) / 3);
  ctx.fillRect(-13, -R + 20, 26, R - 46);
  ctx.restore();
  ctx.save();
  ctx.rotate(Math.PI / 2 - (Math.PI * 2) / 3);
  ctx.fillRect(-13, -R + 20, 26, R - 46);
  ctx.restore();
  // Hub.
  ctx.fillStyle = '#14161a';
  ctx.beginPath();
  ctx.arc(0, 0, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#ffd32a';
  ctx.font = '700 20px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1', 0, 1);
  ctx.restore();

  ctx.restore();
}
