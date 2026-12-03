// render/sprites.js — flat vector race cars AND the photorealistic
// sprites. ROUND 5 (2026-12-03): the user rejected the blueprint look
// and wants REALISTIC — real cars, real asphalt, real grass. The six
// photo cars are sliced from the user-approved sheet
// (gen-art/media-generation-cars-real-sheet-…webp): clean top-down
// shots, grey studio background chroma-keyed to transparent by
// tools/asset-prep.py, no halo, no white fringe. The flat vector car
// stays as a fallback if a sprite ever fails to load.
//
// Sprite geometry: in the crop the car points DOWN (nose at the bottom,
// +y). drawPhotoCar rotates by (heading − π/2) so the nose points along
// the car's heading. Car proportions: length = size, width ≈ 0.40 ×
// length (the crops are ~300×740).

const BODY_W = 0.55; // width / length

/** Sprite file per car number: 0=YOU #1 yellow, 1=VEX #7 red,
 *  2=KAI #12 blue, 3=MIRA #23 purple, 4=ORO #31 orange, 5=JUNO #44 green. */
export const CAR_SPRITE_INDEX = { 1: 0, 7: 1, 12: 2, 23: 3, 31: 4, 44: 5 };

/** Load the six car sprites. Resolves to an array of 6 images (or
 *  rejects — the caller falls back to flat vector cars). */
export function loadCarSprites() {
  const loads = [0, 1, 2, 3, 4, 5].map(
    (i) =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error(`car-${i}.png failed to load`));
        img.src = `assets/car-${i}.png`;
      }),
  );
  return Promise.all(loads);
}

/**
 * Draw a photorealistic car sprite.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} car - { x, y, heading }
 * @param {number} size - car length in the caller's units
 * @param {HTMLImageElement} img - the sprite (nose down)
 * @param {boolean} [shadow=true]
 */
export function drawPhotoCar(ctx, car, size, img, shadow = true) {
  const { x, y, heading } = car;
  const L = size;
  const Wd = size * (img.naturalWidth / img.naturalHeight);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading - Math.PI / 2);
  if (shadow) {
    // Soft contact shadow under the car (the sprite keeps a faint one;
    // this grounds it on the asphalt).
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(0, Wd * 0.08, L * 0.52, Wd * 0.54, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.drawImage(img, -Wd / 2, -L / 2, Wd, L);
  ctx.restore();
}

/**
 * Draw a flat vector race car.
 * @param {CanvasRenderingContext2D} ctx
 * @param {Object} car - { x, y, heading, colour, number }
 * @param {number} size - car length in the caller's units (world or screen)
 * @param {boolean} [shadow=true] - flat dark ellipse under the car
 */
export function drawFlatCar(ctx, car, size, shadow = true) {
  const { x, y, heading, colour, number } = car;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(heading);

  const L = size;
  const W = size * BODY_W;
  const hl = L / 2;
  const hw = W / 2;

  // Flat shadow (one solid dark ellipse, no gradient).
  if (shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, W * 0.12, hl * 1.02, hw * 1.02, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const outline = '#ffffff';
  ctx.lineWidth = Math.max(2, size * 0.035);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = outline;

  // ── Wheels: four solid black blocks, white rim line ─────────────
  ctx.fillStyle = '#14161a';
  const wheelL = L * 0.17;
  const wheelW = W * 0.16;
  const wx1 = L * 0.30; // front axle
  const wx2 = -L * 0.32; // rear axle
  const wy = hw + wheelW * 0.28;
  for (const [wx, wyy] of [[wx1, -wy], [wx1, wy], [wx2, -wy], [wx2, wy]]) {
    ctx.beginPath();
    ctx.roundRect(wx - wheelL / 2, wyy - wheelW / 2, wheelL, wheelW, wheelW * 0.3);
    ctx.fill();
    ctx.stroke();
  }

  // ── Rear wing: dark bar across the back ─────────────────────────
  ctx.fillStyle = '#1d2026';
  ctx.beginPath();
  ctx.roundRect(-hl - L * 0.02, -hw * 1.12, L * 0.06, W * 1.12, L * 0.02);
  ctx.fill();
  ctx.stroke();

  // ── Nose: pointed wedge, body colour, white outline ────────────
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(hl, 0);
  ctx.lineTo(L * 0.18, -hw * 0.62);
  ctx.lineTo(L * 0.18, hw * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // ── Main body: solid colour slab (overlaps the wedge base) ──────
  ctx.beginPath();
  ctx.roundRect(-L * 0.34, -hw * 0.62, L * 0.56, W * 0.62, L * 0.05);
  ctx.fill();
  ctx.stroke();

  // ── Front wing: thin dark bar across the nose ───────────────────
  ctx.fillStyle = '#1d2026';
  ctx.beginPath();
  ctx.roundRect(L * 0.40, -hw * 1.02, L * 0.05, W * 1.02, L * 0.015);
  ctx.fill();
  ctx.stroke();

  // ── Cockpit: dark opening + white helmet dot ────────────────────
  ctx.fillStyle = '#14161a';
  ctx.beginPath();
  ctx.ellipse(-L * 0.02, 0, L * 0.10, W * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(L * 0.02, 0, Math.max(2, size * 0.035), 0, Math.PI * 2);
  ctx.fill();

  // ── Big number, dead centre of the body ─────────────────────────
  ctx.fillStyle = '#ffffff';
  ctx.font = `900 ${Math.round(size * 0.30)}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(number), -L * 0.08, 1);

  ctx.restore();
}

// Backwards-compatible name used by the garage hero in older code.
export const drawVectorCar = drawFlatCar;
