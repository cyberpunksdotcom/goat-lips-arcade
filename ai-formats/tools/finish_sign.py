#!/usr/bin/env python3
"""Finish a poster whose art leaves a blank cream sign: print the real logo and a date into it.

    python3 tools/finish_sign.py IN.png OUT.jpg --date "SAT DEC 5"
"""
import argparse
import sys
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
import print_logo as P


def find_sign(img, band=(.83, .995)):
    """Largest cream panel in the bottom band of the poster: returns (x0, y0, x1, y1)."""
    H, W = img.shape[:2]
    y0, y1 = int(H * band[0]), int(H * band[1])
    reg = img[y0:y1]
    cream = ((reg[..., 0] > 225) & (reg[..., 1] > 205) & (reg[..., 2] > 150) & (reg[..., 2] < 235)).astype(np.uint8)
    cream[:, :int(W * .08)] = 0
    cream[:, int(W * .92):] = 0                      # ignore the paper border of the poster itself
    cream = cv2.morphologyEx(cream, cv2.MORPH_OPEN, np.ones((5, 5), np.uint8))
    n, lab, stats, _ = cv2.connectedComponentsWithStats(cream, 8)
    best = max(range(1, n), key=lambda i: stats[i, cv2.CC_STAT_AREA])
    x, y, w, h = stats[best, :4]
    return int(x), int(y + y0), int(x + w), int(y + y0 + h)


def finish(src, out, date='SAT DEC 5', seed=21, final=True, pad=30):
    c = P.load(src)
    rng = np.random.default_rng(seed)
    x0, y0, x1, y1 = find_sign(c)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    avail = (x1 - x0) - 2 * pad
    ink = np.array([40, 35, 30], np.float32)
    red = np.array([193, 36, 35], np.float32)
    lw = round(avail * .505)
    size = 37.5 * lw / 276
    dm = P.text_mask(date, P.ARVO_BOLD, size, size * .06)
    gap, r = round(lw * .072), max(8, round(lw * .04))
    total = lw + gap + 2 * r + gap + dm.shape[1]
    if total > avail:                               # long date: shrink the whole lockup together
        k = avail / total
        lw, size, gap, r = round(lw * k), size * k, round(gap * k), max(7, round(r * k))
        dm = P.text_mask(date, P.ARVO_BOLD, size, size * .06)
        total = lw + gap + 2 * r + gap + dm.shape[1]
    sx = cx - total / 2
    box = P.print_logo(c, sx + lw / 2, cy, lw, rng, speck=.02, rough=.3)
    P.print_mask(c, P.star_mask(r), red, sx + lw + gap, cy - r, rng, speck=.02, rough=.4)
    P.print_mask(c, dm, ink, sx + lw + gap + 2 * r + gap, cy - dm.shape[0] / 2, rng, speck=.03, rough=.5, patch=.4)
    size_out = P.save(c, out, final=final)
    return {'sign': (x0, y0, x1, y1), 'logo': box, 'out': size_out}


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('out')
    ap.add_argument('--date', default='SAT DEC 5')
    ap.add_argument('--master', action='store_true', help='keep the 1088x1360 size')
    a = ap.parse_args()
    print(finish(a.src, a.out, a.date, final=not a.master))
