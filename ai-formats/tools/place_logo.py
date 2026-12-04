#!/usr/bin/env python3
"""Put the real logo artwork on a poster. The model is told to leave the space empty; this fills it.
  python3 tools/place_logo.py IN OUT [--logo wide|stacked] [--width 620] [--pos bottom-center|bottom-left|bottom-right|top-center] [--margin 70] [--x X --y Y] [--final]
--final also resizes to 1080x1350 and writes a JPEG (use an OUT name ending in .jpg)."""
import argparse, os
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGOS = {'wide': os.path.join(ROOT, 'brand', 'logo_wide.png'), 'stacked': os.path.join(ROOT, 'brand', 'logo_stacked.png')}

def trim(im):
    return im.crop(im.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())

def place(src, out, logo='wide', width=620, pos='bottom-center', margin=70, x=None, y=None, final=False):
    base = Image.open(src).convert('RGBA'); W, H = base.size
    lg = trim(Image.open(LOGOS[logo]).convert('RGBA'))
    lg = lg.resize((width, round(lg.height * width / lg.width)), Image.LANCZOS)
    if x is None:
        x = {'left': margin, 'right': W - margin - lg.width}.get(pos.split('-')[1], (W - lg.width) // 2)
    if y is None:
        y = margin if pos.startswith('top') else H - margin - lg.height
    base.alpha_composite(lg, (int(x), int(y)))
    im = base.convert('RGB')
    if final: im = im.resize((1080, 1350), Image.LANCZOS)
    im.save(out, quality=92, subsampling=0) if out.lower().endswith(('.jpg', '.jpeg')) else im.save(out)
    return (int(x), int(y), lg.width, lg.height)

if __name__ == '__main__':
    p = argparse.ArgumentParser(); p.add_argument('src'); p.add_argument('out')
    p.add_argument('--logo', default='wide', choices=list(LOGOS)); p.add_argument('--width', type=int, default=620)
    p.add_argument('--pos', default='bottom-center'); p.add_argument('--margin', type=int, default=70)
    p.add_argument('--x', type=int); p.add_argument('--y', type=int); p.add_argument('--final', action='store_true')
    a = p.parse_args(); print(place(a.src, a.out, a.logo, a.width, a.pos, a.margin, a.x, a.y, a.final))
