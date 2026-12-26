"""Generate PNG icons (run once: python3 scripts/make-icons.py). Needs Pillow."""
from PIL import Image, ImageDraw
import math, os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
INK = (16, 40, 43); WATER = (51, 140, 237); FOAM = (204, 227, 253)

def draw(size, maskable=False):
    S = size * 4  # supersample
    img = Image.new('RGBA', (S, S), INK + (255,))
    d = ImageDraw.Draw(img)
    scale = 0.62 if maskable else 0.78     # maskable keeps content in the safe zone
    cx, cy = S / 2, S * 0.53
    h = S * scale; w = h * 0.74
    top = cy - h / 2
    # droplet outline polygon: pointed top, round bottom
    pts = []
    r = w / 2
    ccy = top + h - r
    for i in range(0, 181):
        a = math.radians(i)
        pts.append((cx + r * math.cos(a), ccy + r * math.sin(a)))
    # left & right sides curve up to the tip
    left = []; right = []
    for t in range(0, 41):
        u = t / 40
        e = u * u * (3 - 2 * u)
        right.append((cx + r * (1 - e), ccy - (ccy - top) * u))
        left.append((cx - r * (1 - e), ccy - (ccy - top) * u))
    poly = list(reversed(right)) + pts + left
    mask = Image.new('L', (S, S), 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    drop = Image.new('RGBA', (S, S), WATER + (255,))
    # water line (tide line) across the lower drop
    dd = ImageDraw.Draw(drop)
    level = ccy - r * 0.05
    wave = []
    for x in range(0, S + 1, 4):
        wave.append((x, level + math.sin((x / S) * math.pi * 4) * S * 0.018))
    dd.polygon(wave + [(S, S), (0, S)], fill=FOAM + (255,))
    img.paste(drop, (0, 0), mask)
    return img.resize((size, size), Image.LANCZOS)

draw(192).save(f'{OUT}/icon-192.png')
draw(512).save(f'{OUT}/icon-512.png')
draw(512, True).save(f'{OUT}/icon-maskable-512.png')
draw(180).save(f'{OUT}/apple-touch-icon.png')
# Android status-bar badge: only the alpha channel is used, so it must be a white shape on transparent.
b = Image.new('RGBA', (384, 384), (0, 0, 0, 0))
bd = ImageDraw.Draw(b)
bd.ellipse((82, 140, 302, 360), fill=(255, 255, 255, 255))
bd.polygon([(192, 20), (94, 196), (290, 196)], fill=(255, 255, 255, 255))
b.resize((96, 96), Image.LANCZOS).save(f'{OUT}/badge-96.png')
print('icons written')
