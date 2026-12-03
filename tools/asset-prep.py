#!/usr/bin/env python3
"""APEX GRIP round 5 asset prep: slice the 6 photorealistic cars from the
sheet (chroma-key the light-grey studio background to transparent) and
make the asphalt + grass textures seamlessly tileable (mirror-tile crop).

Inputs (user-approved, gen-art/):
  media-generation-cars-real-sheet-0-11914cfa-df11-4b03-86ea-7465ca5836b3.webp
  media-generation-asphalt-real-0-14c6e079-2f6f-4e07-a66a-2694e9862526.webp
  media-generation-grass-real-0-cdf3bd6d-9b56-47c7-92dd-254d98858a25.webp
Outputs (game/assets/, shipped in the repo):
  car-0.png .. car-5.png  (0=YOU yellow #1, 1=VEX red #7, 2=KAI blue #12,
                           3=MIRA purple #23, 4=ORO orange #31, 5=JUNO green #44)
  asphalt-tile.png, grass-tile.png (512x512, seamless)
Verification composites (gen-art/verify/):
  cars-on-asphalt.png (all 6 cars on dark asphalt, like in-game)
  asphalt-3x3.png, grass-3x3.png (3x3 tile grids — seams must be invisible)
"""
import os
from PIL import Image

ROOT = os.path.expanduser('~/workspace/makefun/racing-game')
GEN = os.path.join(ROOT, 'gen-art')
OUT = os.path.join(ROOT, 'game', 'assets')
VERIFY = os.path.join(GEN, 'verify')
os.makedirs(OUT, exist_ok=True)
os.makedirs(VERIFY, exist_ok=True)

SHEET = os.path.join(GEN, 'media-generation-cars-real-sheet-0-11914cfa-df11-4b03-86ea-7465ca5836b3.webp')
ASPHALT = os.path.join(GEN, 'media-generation-asphalt-real-0-14c6e079-2f6f-4e07-a66a-2694e9862526.webp')
GRASS = os.path.join(GEN, 'media-generation-grass-real-0-cdf3bd6d-9b56-47c7-92dd-254d98858a25.webp')

# ---------------------------------------------------------------- cars ----
sheet = Image.open(SHEET).convert('RGB')
W, H = sheet.size
print(f'sheet: {W}x{H}')
px = sheet.load()
# Background sample: corners are clean studio grey.
bg = px[8, 8]
print(f'bg sample: {bg}')

def is_bg(r, g, b):
    # Studio grey: channels all close to the sampled background and
    # desaturated. Tyres are near-black (far from bg), bodies are vivid.
    d = max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2]))
    sat = max(r, g, b) - min(r, g, b)
    return d < 26 and sat < 22

# Ink columns: a column is "ink" if it holds clearly non-background
# pixels (strict threshold — the soft floor shadows sit at d 20-50 and
# must not bridge the gaps between cars).
ink = [0] * W
for x in range(W):
    c = 0
    for y in range(0, H, 3):
        r, g, b = px[x, y]
        if max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2])) > 60:
            c += 1
    ink[x] = c
# Group consecutive ink columns into 6 clusters.
clusters = []
in_run = False
start = 0
for x in range(W):
    if ink[x] > 4 and not in_run:
        in_run = True
        start = x
    elif ink[x] <= 4 and in_run:
        in_run = False
        clusters.append((start, x - 1))
if in_run:
    clusters.append((start, W - 1))
# Merge clusters separated by < 12 px (a car is one object).
merged = []
for c in clusters:
    if merged and c[0] - merged[-1][1] < 12:
        merged[-1] = (merged[-1][0], c[1])
    else:
        merged.append(c)
print(f'car column clusters: {merged}')
assert len(merged) == 6, f'expected 6 cars, found {len(merged)}'

for i, (x0, x1) in enumerate(merged):
    # Tight vertical bounds for this column band.
    y0, y1 = H, 0
    for x in range(x0, x1 + 1, 2):
        for y in range(H):
            r, g, b = px[x, y]
            if not is_bg(r, g, b):
                if y < y0:
                    y0 = y
                if y > y1:
                    y1 = y
    pad = 6
    box = (max(0, x0 - pad), max(0, y0 - pad), min(W, x1 + pad + 1), min(H, y1 + pad + 1))
    crop = sheet.crop(box).convert('RGBA')
    # Chroma-key: alpha from distance to the studio grey. The floor
    # shadow is a soft grey cloud (d 20-60): anything that still looks
    # grey must go fully transparent, or it shows as a light mist on
    # dark asphalt. Hard cut below 40, narrow feather 40-58. Car parts
    # are vivid or near-black (d >> 60), so nothing real is lost.
    cpx = crop.load()
    cw, ch = crop.size
    for y in range(ch):
        for x in range(cw):
            r, g, b, _ = cpx[x, y]
            d = max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2]))
            sat = max(r, g, b) - min(r, g, b)
            if d < 40 and sat < 28:
                a = 0
            elif d < 58 and sat < 34:
                a = int(255 * (d - 40) / 18)
            else:
                a = 255
            cpx[x, y] = (r, g, b, a)
    # Trim fully-transparent borders.
    bbox = crop.getbbox()
    crop = crop.crop(bbox)
    out = os.path.join(OUT, f'car-{i}.png')
    crop.save(out)
    print(f'car-{i}: box {box} -> {crop.size} saved {os.path.getsize(out)//1024} KiB')

# ------------------------------------------------------- seamless tiles ---
def seamless(src_path, out_path, size=512, mirror=False):
    img = Image.open(src_path).convert('RGB')
    w, h = img.size
    if mirror:
        # Mirror-tile 2x2, then crop the central tile: edges meet their
        # own mirror image, so the result tiles seamlessly. Fine for
        # fine-grained textures (grass); visible as kaleidoscope diamonds
        # on the asphalt's big tyre marks, so asphalt uses the blend
        # method below instead.
        m = Image.new('RGB', (w * 2, h * 2))
        m.paste(img, (0, 0))
        m.paste(img.transpose(Image.FLIP_LEFT_RIGHT), (w, 0))
        m.paste(img.transpose(Image.FLIP_TOP_BOTTOM), (0, h))
        m.paste(img.transpose(Image.ROTATE_180), (w, h))
        cx, cy = w // 2, h // 2
        tile = m.crop((cx, cy, cx + w, cy + h))
    else:
        # Offset-blend: roll the image by half. The rolled copy is
        # seamless at its OUTER edges (they are the original's middle),
        # but has seam lines crossing at its centre (x=w/2, y=h/2) — the
        # original is continuous exactly there. So blend the rolled copy
        # with the original across a cross-shaped band around the centre:
        # away from the cross the tile is the rolled copy (seamless
        # edges), inside the band it is the original (no seam there).
        # No mirroring, the organic pattern stays random.
        from PIL import ImageChops
        rolled = ImageChops.offset(img, w // 2, h // 2)
        B = 110  # blend half-width
        mask = Image.new('L', (w, h), 0)
        mp = mask.load()
        for y in range(h):
            dy = abs(y - h // 2)
            for x in range(w):
                dx = abs(x - w // 2)
                d = min(dx, dy)
                mp[x, y] = 255 if d >= B else int(255 * d / B)
        tile = Image.composite(rolled, img, mask)
    tile = tile.resize((size, size), Image.LANCZOS)
    tile.save(out_path)
    print(f'{os.path.basename(out_path)}: {img.size} -> {size}x{size} seamless, {os.path.getsize(out_path)//1024} KiB')
    return tile

asphalt_tile = seamless(ASPHALT, os.path.join(OUT, 'asphalt-tile.png'), mirror=False)
grass_tile = seamless(GRASS, os.path.join(OUT, 'grass-tile.png'), mirror=True)

# ----------------------------------------------------------- verification --
# 3x3 tile grids — a seam shows up as a visible line.
for name, tile in (('asphalt', asphalt_tile), ('grass', grass_tile)):
    grid = Image.new('RGB', (tile.width * 3, tile.height * 3))
    for gy in range(3):
        for gx in range(3):
            grid.paste(tile, (gx * tile.width, gy * tile.height))
    grid.save(os.path.join(VERIFY, f'{name}-3x3.png'))
# All 6 cars composited on dark asphalt, at in-game overview scale.
bg_img = Image.new('RGB', (1280, 320), (38, 40, 44))
for i in range(6):
    car = Image.open(os.path.join(OUT, f'car-{i}.png'))
    car.thumbnail((170, 300))
    bg_img.paste(car, (30 + i * 205, 160 - car.height // 2), car)
bg_img.save(os.path.join(VERIFY, 'cars-on-asphalt.png'))
# Same cars on a checkerboard: any remaining halo shows up at once.
chk = Image.new('RGB', (1280, 320), (200, 200, 200))
for yy in range(0, 320, 40):
    for xx in range(0, 1280, 40):
        if (xx // 40 + yy // 40) % 2 == 0:
            chk.paste((120, 120, 120), (xx, yy, xx + 40, yy + 40))
for i in range(6):
    car = Image.open(os.path.join(OUT, f'car-{i}.png'))
    car.thumbnail((170, 300))
    chk.paste(car, (30 + i * 205, 160 - car.height // 2), car)
chk.save(os.path.join(VERIFY, 'cars-on-checker.png'))
print('verification composites in', VERIFY)
