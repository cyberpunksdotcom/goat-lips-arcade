#!/usr/bin/env python3
"""Put the real Goat Lips logo into a poster so it reads as printed with the rest.

The model is asked to leave a purpose-built space for the logo (a menu masthead,
a footer band, a label box). This module then prints the real artwork there:
the logo picks up the grain of whatever it sits on, gets the same worn-ink
specks as the poster's own lettering, and can be flanked by small type, rules
and stars set in the poster's style.

Only real logo artwork is used; nothing here redraws or retypes the wordmark.
"""
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

KIT = Path(__file__).resolve().parents[1]
LOGOS = {'wide': KIT / 'brand' / 'logo_wide.png', 'stacked': KIT / 'brand' / 'logo_stacked.png'}
ARVO_BOLD = str(KIT / 'brand' / 'fonts' / 'Arvo-Bold.ttf')
SS = 3


def load(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32)


def save(canvas, out, final=True, quality=93):
    im = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8))
    if final:
        im = im.resize((1080, 1350), Image.LANCZOS)
    out = Path(out)
    out.parent.mkdir(parents=True, exist_ok=True)
    if out.suffix.lower() in ('.jpg', '.jpeg'):
        im.save(out, quality=quality, subsampling=0)
    else:
        im.save(out)
    return im.size


def wear(alpha, rng, speck=.025, rough=.35, patch=.4):
    """Worn-ink look for a mask: slightly ragged edge and small paper specks.

    The noise is made on a padded canvas so that small marks (a star, a short word)
    get the same statistics as large ones.
    """
    pad = 96
    m0 = alpha.astype(np.float32)
    m = np.pad(m0, pad)
    n = cv2.GaussianBlur(rng.normal(0, 1, m.shape).astype(np.float32), (0, 0), 1.1)
    n /= n.std() + 1e-6
    soft = cv2.GaussianBlur(m, (0, 0), .6)
    edge = np.clip((soft + .12 * rough * n - .5) * 5 + .5, 0, 1) if rough else m
    edge = np.minimum(edge, np.clip(m * 1.6, 0, 1))                       # never grow past the artwork
    fine = cv2.GaussianBlur(rng.random(m.shape).astype(np.float32), (0, 0), .62)
    fine = (fine - fine.mean()) / (fine.std() + 1e-6)
    low = cv2.GaussianBlur(rng.normal(0, 1, m.shape).astype(np.float32), (0, 0), 22)
    low = np.clip(low / (low.std() + 1e-6), -2, 2)
    level = np.quantile(fine, 1 - speck)
    holes = np.clip((fine - level + patch * .45 * low) * 3.2, 0, 1)
    out = edge * (1 - .9 * holes)
    return out[pad:-pad, pad:-pad]


def grain_of(region):
    """How the surface under a mark varies around its local tone (ratio, about 1)."""
    base = cv2.GaussianBlur(region, (0, 0), 7)
    return np.clip(region / np.maximum(base, 1), .8, 1.2)


def lay(canvas, alpha, rgb, x, y):
    """Composite a colour layer (flat colour or HxWx3 image) through alpha, keeping surface grain."""
    h, w = alpha.shape
    H, W = canvas.shape[:2]
    x, y = int(round(x)), int(round(y))
    x0, y0, x1, y1 = max(x, 0), max(y, 0), min(x + w, W), min(y + h, H)
    if x1 <= x0 or y1 <= y0:
        return
    a = alpha[y0 - y:y1 - y, x0 - x:x1 - x, None]
    bg = canvas[y0:y1, x0:x1]
    col = np.asarray(rgb, np.float32)
    if col.ndim == 3:
        col = col[y0 - y:y1 - y, x0 - x:x1 - x]
    inked = np.clip(col * grain_of(bg), 0, 255)
    canvas[y0:y1, x0:x1] = bg * (1 - a) + inked * a


def print_logo(canvas, cx, cy, width, rng, logo='wide', speck=.02, rough=.3, patch=.35):
    """Print the logo centred on (cx, cy) at the given width. Returns its box (x, y, w, h)."""
    lg = Image.open(LOGOS[logo]).convert('RGBA')
    lg = lg.crop(lg.getbbox())
    h = round(lg.height * width / lg.width)
    arr = np.asarray(lg.resize((width, h), Image.LANCZOS)).astype(np.float32)
    a = wear(arr[..., 3] / 255, rng, speck, rough, patch)
    x, y = round(cx - width / 2), round(cy - h / 2)
    lay(canvas, a, arr[..., :3], x, y)
    return x, y, width, h


def text_mask(txt, font_path, size, tracking=0.0, variation=None):
    f = ImageFont.truetype(font_path, round(size * SS))
    if variation:
        f.set_variation_by_name(variation)
    tr, pad = tracking * SS, 8 * SS
    total = f.getlength(txt) + tr * (len(txt) - 1)
    asc, desc = f.getmetrics()
    im = Image.new('L', (int(total) + 2 * pad, asc + desc + 2 * pad), 0)
    d = ImageDraw.Draw(im)
    for i, ch in enumerate(txt):
        d.text((pad + f.getlength(txt[:i + 1]) - f.getlength(ch) + tr * i, pad), ch, font=f, fill=255)
    im = im.crop(im.getbbox())
    im = im.resize((round(im.width / SS), round(im.height / SS)), Image.LANCZOS)
    return np.asarray(im).astype(np.float32) / 255


def star_mask(r):
    R = r * SS
    pts = []
    for i in range(10):
        ang = -np.pi / 2 + i * np.pi / 5
        rad = R if i % 2 == 0 else R * .42
        pts.append((R + rad * np.cos(ang), R + rad * np.sin(ang)))
    im = Image.new('L', (2 * R, 2 * R), 0)
    ImageDraw.Draw(im).polygon(pts, fill=255)
    return np.asarray(im.resize((2 * r, 2 * r), Image.LANCZOS)).astype(np.float32) / 255


def print_mask(canvas, mask, colour, x, y, rng, **kw):
    """Print a text/shape mask with its top-left at (x, y) in worn ink."""
    lay(canvas, wear(mask, rng, **kw), colour, x, y)


def print_text(canvas, txt, font_path, size, colour, rng, cx=None, cy=None, left=None, right=None,
               tracking=0.0, variation=None, **kw):
    """Print a line of type; anchor by centre (cx), left edge or right edge; cy is its vertical centre."""
    m = text_mask(txt, font_path, size, tracking, variation)
    h, w = m.shape
    x = left if left is not None else (right - w if right is not None else cx - w / 2)
    print_mask(canvas, m, colour, x, cy - h / 2, rng, **kw)
    return int(round(x)), int(round(cy - h / 2)), w, h
