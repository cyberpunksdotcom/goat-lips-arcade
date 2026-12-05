#!/usr/bin/env python3
"""Drop an animated character (frames from a generated GIF sprite) into a finished poster.

The poster stays pixel-for-pixel as it is (type, logo, borders). Only the character
changes: the still one is lifted off the paper, and each sprite frame is cut out
along its outline and set down in the same place.
"""
import glob
import subprocess
from pathlib import Path

import cv2
import numpy as np
from PIL import Image


def paper_of(a, band=8):
    edge = np.concatenate([a[:band].reshape(-1, 3), a[-band:].reshape(-1, 3),
                           a[:, :band].reshape(-1, 3), a[:, -band:].reshape(-1, 3)])
    return np.median(edge, axis=0)


def cutout(frame, strong=58, min_area=36):
    """Alpha for the drawn character: everything enclosed by ink, not just the ink itself."""
    a = frame.astype(np.float32)
    d = np.abs(a - paper_of(a)).sum(2)
    ink = (d > strong).astype(np.uint8)
    ink = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((3, 3), np.uint8))
    h, w = ink.shape
    flood = np.zeros((h + 2, w + 2), np.uint8)
    canvas = ink.copy()
    for x in range(0, w, 4):
        for y in (0, h - 1):
            if canvas[y, x] == 0:
                cv2.floodFill(canvas, flood, (x, y), 2)
    for y in range(0, h, 4):
        for x in (0, w - 1):
            if canvas[y, x] == 0:
                cv2.floodFill(canvas, flood, (x, y), 2)
    fg = (canvas != 2).astype(np.uint8)
    n, lab, stats, _ = cv2.connectedComponentsWithStats(fg, 8)
    keep = np.zeros_like(fg)
    for i in range(1, n):
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            keep[lab == i] = 1
    return keep.astype(np.float32)


def clean_plate(poster, box, strong=44, grow=7, patches=None, seed=3, edge=14):
    """Lift whatever is drawn inside box (x0, y0, x1, y1) and relay the panel as even paper.

    The whole panel is re-laid, not just the drawing's footprint, so no ghost of its
    outline is left behind: slow tone from the panel's own clear paper, plus mottle and
    grain borrowed from clean patches of the same poster.
    """
    x0, y0, x1, y1 = box
    reg = poster[y0:y1, x0:x1].copy()
    paper = np.median(reg.reshape(-1, 3), axis=0)
    drawn = (np.abs(reg - paper).sum(2) > strong).astype(np.uint8)
    drawn = cv2.dilate(drawn, np.ones((grow * 2 + 1,) * 2, np.uint8))
    clear = (1 - drawn).astype(np.float32)
    k = (0, 0)
    def spread(sig):
        num = cv2.GaussianBlur(reg * clear[..., None], k, sig)
        den = cv2.GaussianBlur(clear, k, sig)[..., None]
        return num / np.maximum(den, 1e-3), den
    near, den = spread(60)
    far, _ = spread(220)                      # reaches across the widest part of the drawing
    w = np.clip(den / .35, 0, 1)
    tone = cv2.GaussianBlur(near * w + far * (1 - w), k, 30)
    rng = np.random.default_rng(seed)
    tiles = np.zeros_like(reg)
    srcs = []
    for px0, py0, px1, py1 in patches:
        src = poster[py0:py1, px0:px1]
        srcs.append(src - cv2.GaussianBlur(src, k, 30))
    ty = 0
    while ty < reg.shape[0]:
        tx = 0
        row_h = None
        while tx < reg.shape[1]:
            t = srcs[int(rng.integers(0, len(srcs)))]
            if rng.random() < .5: t = t[::-1]
            if rng.random() < .5: t = t[:, ::-1]
            gh, gw = t.shape[:2]
            row_h = gh if row_h is None else min(row_h, gh)
            hh, ww = min(row_h, reg.shape[0] - ty), min(gw, reg.shape[1] - tx)
            tiles[ty:ty + hh, tx:tx + ww] = t[:hh, :ww]
            tx += gw
        ty += row_h
    # soften the joins between tiles so only fine grain repeats
    tiles = tiles - cv2.GaussianBlur(tiles, k, 18) + cv2.GaussianBlur(cv2.GaussianBlur(tiles, k, 18), k, 6)
    fill = tone + tiles
    gate = np.zeros(reg.shape[:2], np.float32)
    gate[edge:-edge, edge:-edge] = 1
    gate = cv2.GaussianBlur(gate, k, edge / 2)[..., None]
    # keep the original where it is clear near the edge; always replace the drawing itself
    soft = np.maximum(gate, cv2.GaussianBlur(drawn.astype(np.float32), k, 2.2)[..., None])
    out = poster.copy()
    out[y0:y1, x0:x1] = reg * (1 - soft) + fill * soft
    return out


def build(poster_path, frames_glob, out_dir, box, patches, scale, centre, sharpen=.5, top_fade=22):
    poster = np.asarray(Image.open(poster_path).convert('RGB')).astype(np.float32)
    plate = clean_plate(poster, box, patches=patches)
    poster_paper = np.median(plate[box[1]:box[3], box[0]:box[2]].reshape(-1, 3), axis=0)
    H, W = plate.shape[:2]
    files = sorted(glob.glob(frames_glob))
    frames = [np.asarray(Image.open(f).convert('RGB')) for f in files]
    alphas = [cutout(f) for f in frames]
    union = np.max(alphas, axis=0)
    ys, xs = np.where(union > 0)
    ucx, ucy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
    fh, fw = frames[0].shape[:2]
    sw, sh = round(fw * scale), round(fh * scale)
    ox, oy = round(centre[0] - ucx * scale), round(centre[1] - ucy * scale)
    x0, y0, x1, y1 = box
    gate = np.zeros((H, W), np.float32)
    gate[y0 + 4:y1 - 4, x0 + 4:x1 - 4] = 1
    gate = cv2.GaussianBlur(gate, (0, 0), 3)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    info = {'sprite_bbox': (int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())), 'placed_at': (ox, oy, sw, sh)}
    for i, (f, a) in enumerate(zip(frames, alphas)):
        ff = f.astype(np.float32)
        sp = paper_of(ff)
        near = np.exp(-np.abs(ff - sp).sum(2) / 28.0)[..., None]          # paper-coloured bits inside the outline
        ff = ff + (poster_paper - sp) * near                                # take the poster's paper tone
        if top_fade:                                                        # notes drifting off the top fade out
            a = a.copy(); a[:top_fade] *= np.linspace(0, 1, top_fade, dtype=np.float32)[:, None]
        big = cv2.resize(ff, (sw, sh), interpolation=cv2.INTER_LANCZOS4)
        if sharpen:
            big = np.clip(big + sharpen * (big - cv2.GaussianBlur(big, (0, 0), 1.4)), 0, 255)
        al = cv2.resize(a, (sw, sh), interpolation=cv2.INTER_LINEAR)
        al = np.clip(cv2.GaussianBlur(al, (0, 0), 1.0) * 1.15 - .05, 0, 1)
        full_rgb = np.zeros_like(plate)
        full_a = np.zeros((H, W), np.float32)
        sx0, sy0 = max(ox, 0), max(oy, 0)
        sx1, sy1 = min(ox + sw, W), min(oy + sh, H)
        full_rgb[sy0:sy1, sx0:sx1] = big[sy0 - oy:sy1 - oy, sx0 - ox:sx1 - ox]
        full_a[sy0:sy1, sx0:sx1] = al[sy0 - oy:sy1 - oy, sx0 - ox:sx1 - ox]
        full_a *= gate
        comp = plate * (1 - full_a[..., None]) + full_rgb * full_a[..., None]
        Image.fromarray(np.clip(comp, 0, 255).astype(np.uint8)).save(out_dir / f'f{i:02d}.png')
    Image.fromarray(np.clip(plate, 0, 255).astype(np.uint8)).save(out_dir / 'plate.png')
    return info


def encode(frames_dir, gif_out, mp4_out, frame_ms=110, gif_w=720, loops=6):
    fps = 1000 / frame_ms
    d = str(frames_dir)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-framerate', f'{fps:.4f}', '-i', f'{d}/f%02d.png',
                    '-vf', f'scale={gif_w}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
                    '-loop', '0', gif_out], check=True)
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-stream_loop', str(loops - 1), '-framerate', f'{fps:.4f}',
                    '-i', f'{d}/f%02d.png', '-vf', 'scale=1080:1350:flags=lanczos,fps=30,format=yuv420p',
                    '-c:v', 'libx264', '-crf', '17', '-preset', 'slow', '-movflags', '+faststart', mp4_out], check=True)
